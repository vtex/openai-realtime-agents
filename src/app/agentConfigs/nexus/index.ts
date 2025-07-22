import { RealtimeAgent } from '@openai/agents/realtime';
import { 
  fetchNexusTeam, 
  parseAgentsCSV, 
  parseToolsCSV 
} from './nexusService';
import { buildNexusAgents } from './agentBuilder';
import { NexusConfig, AgentCSVRow, ToolCSVRow } from './types';

// Export types and services for external use
export * from './types';
export { buildNexusAgents } from './agentBuilder';

/**
 * Loads and builds agents from Nexus configuration
 */
export async function loadNexusAgents(config: NexusConfig): Promise<RealtimeAgent[]> {
  try {
    // Fetch team data from API
    const teamResponse = await fetchNexusTeam(config);
    console.log('[loadNexusAgents] Team response from API:', JSON.stringify(teamResponse, null, 2));
    console.log('[loadNexusAgents] Number of agents from API:', teamResponse.agents.length);
    teamResponse.agents.forEach(agent => {
      console.log(`[loadNexusAgents] API Agent: ${agent.name} (UUID: ${agent.uuid})`);
    });
    
    // Parse CSV files if provided
    let csvAgents: AgentCSVRow[] = [];
    let csvTools: ToolCSVRow[] = [];
    
    if (config.agentsCSV) {
      csvAgents = await parseAgentsCSV(config.agentsCSV);
    }
    
    if (config.toolsCSV) {
      csvTools = await parseToolsCSV(config.toolsCSV);
    }
    
    // Build agents
    const agents = await buildNexusAgents(
      teamResponse.agents,
      csvAgents,
      csvTools,
      `Nexus Project ${config.projectUuid}`
    );
    
    return agents;
  } catch (error) {
    console.error('Error loading Nexus agents:', error);
    throw new Error(`Failed to load Nexus agents: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

// Create a placeholder scenario that will be populated dynamically
export const nexusScenario: RealtimeAgent[] = []; 