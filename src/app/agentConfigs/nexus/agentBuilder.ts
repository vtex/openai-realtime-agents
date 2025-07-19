import { RealtimeAgent, tool } from '@openai/agents/realtime';
import { 
  NexusAgent, 
  AgentCSVRow, 
  ToolSkillDefinition,
  ToolFunction
} from './types';
import { createLambdaToolExecutor } from './lambdaExecutor';
import { getAgentTools } from './nexusService';
import { ToolCSVRow } from './types';

/**
 * Converts tool parameter format from Nexus to OpenAI format
 */
function convertToolParameters(nexusParams: ToolFunction['parameters']): {
  type: 'object';
  properties: Record<string, any>;
  required: string[];
  additionalProperties: boolean;
} {
  const properties: Record<string, any> = {};
  const required: string[] = [];

  // Nexus parameters are an array of parameter objects
  for (const param of nexusParams) {
    const [paramName, paramDef] = Object.entries(param)[0];
    
    if (paramDef.required) {
      required.push(paramName);
    }

    // Convert parameter definition
    const propDef: any = {
      type: paramDef.type,
      description: paramDef.description
    };

    if (paramDef.enum) {
      propDef.enum = paramDef.enum;
    }

    if (paramDef.pattern) {
      propDef.pattern = paramDef.pattern;
    }

    if (paramDef.items) {
      propDef.items = paramDef.items;
    }

    properties[paramName] = propDef;
  }

  return {
    type: 'object' as const,
    properties,
    required,
    additionalProperties: false
  };
}

/**
 * Creates OpenAI tools from Nexus tool definitions
 */
function createToolsFromNexusSkills(
  skills: ToolSkillDefinition[],
  agentName: string
): ReturnType<typeof tool>[] {
  const tools: ReturnType<typeof tool>[] = [];

  for (const skill of skills) {
    if (!skill.functionSchema?.functions) continue;

    for (const func of skill.functionSchema.functions) {
      const lambdaArn = skill.actionGroupExecutor?.lambda;
      
      if (!lambdaArn) {
        console.warn(`No Lambda ARN found for tool ${func.name}`);
        continue;
      }

      // Create the tool with Lambda executor
      const openAITool = tool({
        name: func.name,
        description: `Tool ${func.name} for agent ${agentName}`,
        parameters: convertToolParameters(func.parameters) as any,
        execute: createLambdaToolExecutor(lambdaArn)
      });

      tools.push(openAITool);
    }
  }

  return tools;
}

/**
 * Builds a RealtimeAgent from Nexus data
 */
export function buildAgentFromNexus(
  nexusAgent: NexusAgent,
  csvData: AgentCSVRow | undefined,
  tools: ToolCSVRow[],
  otherAgents?: RealtimeAgent[]
): RealtimeAgent {
  // Get tools for this agent
  const agentTools = getAgentTools(nexusAgent.uuid, tools);
  const openAITools = createToolsFromNexusSkills(agentTools, nexusAgent.name);

  // Prepare instructions
  let instructions = nexusAgent.description || '';
  
  if (csvData?.instruction) {
    instructions = csvData.instruction;
  }

  // Add collaboration instructions if this is not the supervisor
  if (csvData?.collaboration_instructions) {
    instructions += `\n\n## Collaboration Instructions\n${csvData.collaboration_instructions}`;
  }

  // Create the agent
  const agent = new RealtimeAgent({
    name: nexusAgent.id || nexusAgent.name.toLowerCase().replace(/\s+/g, '_'),
    voice: 'sage',
    instructions,
    tools: openAITools,
    handoffs: otherAgents || [],
    handoffDescription: nexusAgent.description
  });

  return agent;
}

/**
 * Builds the supervisor agent with dynamic collaborators
 */
export function buildSupervisorAgent(
  collaboratorAgents: RealtimeAgent[],
  projectName: string = 'Nexus Project'
): RealtimeAgent {
  // Build collaboration instructions from all agents
  let collaborationSection = '## Available Collaborator Agents\n\n';
  
  for (const agent of collaboratorAgents) {
    collaborationSection += `### ${agent.name}\n`;
    collaborationSection += `${agent.handoffDescription || 'No description available'}\n\n`;
  }

  const supervisorInstructions = `
You are the Supervisor Agent for ${projectName}. Your role is to understand user requests, 
coordinate with specialized agents, and ensure the user gets the best possible assistance.

# General Instructions
- You are the first point of contact for all user interactions
- Analyze each user request carefully to determine which collaborator agent should handle it
- You can hand off conversations to specialized agents when their expertise is needed
- Always maintain context and ensure smooth transitions between agents
- If no suitable agent is available, handle the request yourself or explain the limitation

${collaborationSection}

# Handoff Guidelines
- Only hand off to agents when their specific expertise is required
- Provide clear context to the receiving agent about what the user needs
- Monitor for situations where a different agent might be better suited
- You can take back control if needed to redirect or clarify

# Communication Style
- Be professional, clear, and helpful
- Set expectations about what can be accomplished
- Guide users to the right resources or agents
- Maintain a consistent experience across all interactions
`;

  return new RealtimeAgent({
    name: 'supervisor',
    voice: 'sage',
    instructions: supervisorInstructions,
    tools: [], // Supervisor typically doesn't need tools, just handoff capability
    handoffs: collaboratorAgents,
    handoffDescription: 'Main supervisor agent that coordinates all interactions'
  });
}

/**
 * Builds all agents from Nexus data
 */
export async function buildNexusAgents(
  apiAgents: NexusAgent[],
  csvAgents: AgentCSVRow[],
  toolsData: ToolCSVRow[],
  projectName?: string
): Promise<RealtimeAgent[]> {
  const collaboratorAgents: RealtimeAgent[] = [];
  
  // First pass: create all collaborator agents without handoffs
  for (const apiAgent of apiAgents) {
    const csvData = csvAgents.find(csv => csv.uuid === apiAgent.uuid);
    const agent = buildAgentFromNexus(apiAgent, csvData, toolsData);
    collaboratorAgents.push(agent);
  }
  
  // Second pass: update handoffs for each agent to include all other agents
  collaboratorAgents.forEach((agent, index) => {
    const otherAgents = collaboratorAgents.filter((_, i) => i !== index);
    (agent as any).handoffs = otherAgents;
  });
  
  // Create supervisor agent
  const supervisor = buildSupervisorAgent(collaboratorAgents, projectName);
  
  // Return supervisor first, then collaborators
  return [supervisor, ...collaboratorAgents];
} 