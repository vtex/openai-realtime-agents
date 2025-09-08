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
import { debugTracer, wrapToolExecutor } from '../../lib/debugUtils';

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
  debugTracer.info(`Creating tools for agent: ${agentName}`, { agentName });
  debugTracer.debug(`Number of skills: ${skills.length}`, { agentName }, { skills });
  
  const tools: ReturnType<typeof tool>[] = [];

  for (const skill of skills) {
    debugTracer.trace(`Processing skill`, { agentName }, skill);
    
    if (!skill.functionSchema?.functions) {
      debugTracer.warn(`Skipping skill - no functionSchema.functions`, { agentName }, skill);
      continue;
    }

    for (const func of skill.functionSchema.functions) {
      debugTracer.debug(`Processing function: ${func.name}`, { agentName, toolName: func.name });
      const lambdaArn = skill.actionGroupExecutor?.lambda;
      
      if (!lambdaArn) {
        debugTracer.error(`No Lambda ARN found for tool ${func.name}`, { agentName, toolName: func.name });
        continue;
      }

      debugTracer.debug(`Lambda ARN: ${lambdaArn}`, { agentName, toolName: func.name });
      debugTracer.trace(`Function parameters`, { agentName, toolName: func.name }, func.parameters);

      // Create the base Lambda executor
      const baseExecutor = createLambdaToolExecutor(lambdaArn);
      
      // Create a safe wrapper that catches errors and returns graceful failures
      const safeExecutor = async (input: any, context?: any) => {
        try {
          return await baseExecutor(input);
        } catch (error) {
          debugTracer.error(`Tool execution failed for ${func.name}`, 
            { agentName, toolName: func.name }, 
            error
          );
          
          // Return a user-friendly error message instead of throwing
          return {
            error: true,
            message: `I'm sorry, but I'm unable to ${func.name.replace(/_/g, ' ')} at the moment. This feature is temporarily unavailable.`,
            details: error instanceof Error ? error.message : 'Unknown error',
            toolName: func.name
          };
        }
      };
      
      // Wrap the safe executor with debug logging
      const wrappedExecutor = wrapToolExecutor(safeExecutor, agentName, func.name);

      // Create the tool with wrapped executor
      const openAITool = tool({
        name: func.name,
        description: skill.actionGroupName ? 
          `${skill.actionGroupName}: ${func.name.replace(/_/g, ' ')}` : 
          `Tool ${func.name} for agent ${agentName}`,
        parameters: convertToolParameters(func.parameters) as any,
        execute: wrappedExecutor
      });

      debugTracer.info(`Created tool: ${func.name}`, { agentName, toolName: func.name });
      console.log(`[createToolsFromNexusSkills] Tool created:`, {
        name: openAITool.name,
        description: openAITool.description,
        hasExecute: !!(openAITool as any).execute,
        tool: openAITool
      });
      tools.push(openAITool);
    }
  }

  debugTracer.info(`Total tools created for ${agentName}: ${tools.length}`, 
    { agentName }, 
    { toolNames: tools.map(t => t.name) }
  );
  console.log(`[createToolsFromNexusSkills] Final tools array for ${agentName}:`, tools.map(t => ({
    name: t.name,
    type: typeof t,
    hasExecute: !!(t as any).execute
  })));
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
  debugTracer.info(`Building agent: ${nexusAgent.name}`, { agentName: nexusAgent.name });
  
  // Log the UUID being used
  console.log(`[buildAgentFromNexus] Agent name: ${nexusAgent.name}`);
  console.log(`[buildAgentFromNexus] Agent UUID from API: ${nexusAgent.uuid}`);
  console.log(`[buildAgentFromNexus] Agent ID: ${nexusAgent.id}`);
  
  // Get tools for this agent
  const agentTools = getAgentTools(nexusAgent.uuid, tools);
  debugTracer.debug(`Found ${agentTools.length} tools for agent`, 
    { agentName: nexusAgent.name }, 
    { toolCount: agentTools.length }
  );
  
  const openAITools = createToolsFromNexusSkills(agentTools, nexusAgent.name);

  // Prepare instructions
  let instructions = nexusAgent.description || '';
  
  if (csvData?.instruction) {
    instructions = csvData.instruction;
    debugTracer.debug(`Using CSV instructions for agent`, { agentName: nexusAgent.name });
  }

  // Add collaboration instructions if this is not the supervisor
  if (csvData?.collaboration_instructions) {
    instructions += `\n\n## Collaboration Instructions\n${csvData.collaboration_instructions}`;
    debugTracer.debug(`Added collaboration instructions`, { agentName: nexusAgent.name });
  }

  // Add a warning if no tools are available
  if (openAITools.length === 0) {
    instructions += `\n\n## Important: No Tools Available\nYou currently have no tools available. Do not attempt to call any functions. If a user asks for something that would require a tool (like checking weather, looking up information, etc.), politely explain that you don't have the capability to perform that specific action at the moment and suggest alternatives or ask if there's something else you can help with through conversation.`;
    debugTracer.warn(`No tools available for agent ${nexusAgent.name}`, { agentName: nexusAgent.name });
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

  debugTracer.info(`Built agent successfully`, 
    { agentName: agent.name }, 
    {
      toolCount: openAITools.length,
      toolNames: openAITools.map(t => t.name),
      handoffCount: (otherAgents || []).length
    }
  );

  // Log the actual agent object to verify tools are attached
  console.log(`[buildAgentFromNexus] Agent built:`, {
    name: agent.name,
    hasTools: !!(agent as any).tools,
    toolCount: (agent as any).tools?.length || 0,
    toolNames: (agent as any).tools?.map((t: any) => t.name) || [],
    agentKeys: Object.keys(agent),
    agent: agent
  });

  // Verify each tool has proper structure
  console.log(`[buildAgentFromNexus] Tool verification for ${agent.name}:`, 
    (agent as any).tools?.map((tool: any, index: number) => ({
      index,
      name: tool.name,
      type: typeof tool,
      hasExecute: typeof tool.execute === 'function',
      executeType: typeof tool.execute,
      hasDescription: !!tool.description,
      hasParameters: !!tool.parameters,
      toolKeys: Object.keys(tool || {}),
      // Check if this is a proper tool object
      isValidTool: !!(tool.name && typeof tool.execute === 'function')
    }))
  );

  return agent;
}

/**
 * Builds the supervisor agent with dynamic collaborators
 */
export function buildSupervisorAgent(
  collaboratorAgents: RealtimeAgent[],
  projectName: string = 'Nexus Project'
): RealtimeAgent {
  debugTracer.info(`Building supervisor agent for project: ${projectName}`, { agentName: 'supervisor' });
  debugTracer.debug(`Collaborator agents`, 
    { agentName: 'supervisor' }, 
    { collaborators: collaboratorAgents.map(a => a.name) }
  );

  // Build collaboration instructions from all agents
  let collaborationSection = '## Available Collaborator Agents\n\n';
  
  for (const agent of collaboratorAgents) {
    collaborationSection += `### ${agent.name}\n`;
    collaborationSection += `${agent.handoffDescription || 'No description available'}\n\n`;
    
    // List the agent's tools if available
    if ((agent as any).tools && (agent as any).tools.length > 0) {
      collaborationSection += `Available tools:\n`;
      for (const tool of (agent as any).tools) {
        collaborationSection += `- ${tool.name}: ${tool.description || 'No description'}\n`;
      }
      collaborationSection += '\n';
    }
  }

  const supervisorInstructions = `
You are the Supervisor Agent for ${projectName}. Your role is to understand user requests, 
coordinate with specialized agents, and ensure the user gets the best possible assistance.

# General Instructions
- You are the first point of contact for all user interactions
- Analyze each user request carefully to determine which collaborator agent should handle it
- You can hand off conversations to specialized agents when their expertise is needed
- Always maintain context and ensure smooth transitions between agents
- If no suitable agent is available, handle the request yourself or explain the limitation politely

${collaborationSection}

# Handoff Guidelines
- Only hand off to agents when their specific expertise is required
- Provide clear context to the receiving agent about what the user needs
- Monitor for situations where a different agent might be better suited
- You can take back control if needed to redirect or clarify
- IMPORTANT: Before handing off to an agent, check if they have the necessary tools available. If an agent has no tools listed, do not hand off tasks that would require tool usage.

# Error Handling
- If an agent's tool fails or returns an error, acknowledge the issue gracefully
- Provide alternative suggestions or workarounds when possible
- Never expose technical error details to the user
- If a feature is temporarily unavailable, inform the user politely and suggest alternatives

# Communication Style
- Be professional, clear, and helpful
- Set expectations about what can be accomplished
- Guide users to the right resources or agents
- Maintain a consistent experience across all interactions
- If you cannot fulfill a request, explain why and offer alternatives

# Example Responses for Tool Failures
- "I apologize, but I'm having trouble accessing that information right now. Let me see what else I can help you with."
- "That feature is temporarily unavailable, but I can help you with [alternative suggestion]."
- "I'm unable to process that request at the moment. Is there something else I can assist you with?"
`;

  const supervisorAgent = new RealtimeAgent({
    name: 'supervisor',
    voice: 'sage',
    instructions: supervisorInstructions,
    tools: [], // Supervisor typically doesn't need tools, just handoff capability
    handoffs: collaboratorAgents,
    handoffDescription: 'Main supervisor agent that coordinates all interactions'
  });

  debugTracer.info(`Built supervisor agent successfully`, 
    { agentName: 'supervisor' }, 
    { handoffCount: collaboratorAgents.length }
  );

  return supervisorAgent;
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
  debugTracer.info(`Building all Nexus agents`, {}, { 
    apiAgentCount: apiAgents.length,
    csvAgentCount: csvAgents.length,
    toolCount: toolsData.length
  });

  const collaboratorAgents: RealtimeAgent[] = [];
  
  // First pass: create all collaborator agents without handoffs
  for (const apiAgent of apiAgents) {
    debugTracer.debug(`Creating collaborator agent: ${apiAgent.name}`, { agentName: apiAgent.name });
    const csvData = csvAgents.find(csv => csv.uuid === apiAgent.uuid);
    
    if (!csvData) {
      console.warn(`[buildNexusAgents] WARNING: Agent ${apiAgent.name} (UUID: ${apiAgent.uuid}) has no CSV data and may not function properly`);
    }
    
    const agent = buildAgentFromNexus(apiAgent, csvData, toolsData);
    collaboratorAgents.push(agent);
  }
  
  // Second pass: update handoffs for each agent to include all other agents
  debugTracer.info(`Updating agent handoffs`, {});
  collaboratorAgents.forEach((agent, index) => {
    const otherAgents = collaboratorAgents.filter((_, i) => i !== index);
    (agent as any).handoffs = otherAgents;
    debugTracer.debug(`Updated handoffs for ${agent.name}`, 
      { agentName: agent.name }, 
      { handoffAgents: otherAgents.map(a => a.name) }
    );
  });
  
  // Create supervisor agent
  const supervisor = buildSupervisorAgent(collaboratorAgents, projectName);
  
  const allAgents = [supervisor, ...collaboratorAgents];
  debugTracer.info(`Successfully built all agents`, {}, {
    totalAgents: allAgents.length,
    agentNames: allAgents.map(a => a.name)
  });
  
  // Return supervisor first, then collaborators
  return allAgents;
} 