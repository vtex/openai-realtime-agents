import { 
  NexusTeamResponse, 
  NexusConfig, 
  AgentCSVRow, 
  ToolCSVRow,
  ToolSkillDefinition 
} from './types';

/**
 * Fetches the team agents from Nexus API
 */
export async function fetchNexusTeam(config: NexusConfig): Promise<NexusTeamResponse> {
  const response = await fetch(
    `https://nexus.weni.ai/api/agents/teams/${config.projectUuid}`,
    {
      headers: {
        'Authorization': `Bearer ${config.bearerToken}`,
        'Content-Type': 'application/json',
      },
    }
  );

  if (!response.ok) {
    throw new Error(`Failed to fetch Nexus team: ${response.statusText}`);
  }

  return response.json();
}

/**
 * Parses a CSV string into an array of objects
 */
function parseCSV<T>(csvContent: string, headers: string[]): T[] {
  const lines = csvContent.trim().split('\n');
  const results: T[] = [];
  
  // Skip header line
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) continue;
    
    // Simple CSV parsing - handles quoted values with commas
    const values: string[] = [];
    let current = '';
    let inQuotes = false;
    
    for (let j = 0; j < line.length; j++) {
      const char = line[j];
      
      if (char === '"') {
        if (inQuotes && line[j + 1] === '"') {
          // Escaped quote
          current += '"';
          j++; // Skip next quote
        } else {
          inQuotes = !inQuotes;
        }
      } else if (char === ',' && !inQuotes) {
        values.push(current);
        current = '';
      } else {
        current += char;
      }
    }
    values.push(current); // Add last value
    
    // Create object from values
    const obj: any = {};
    headers.forEach((header, index) => {
      obj[header] = values[index] || '';
    });
    results.push(obj as T);
  }
  
  return results;
}

/**
 * Reads and parses the agents CSV file
 */
export async function parseAgentsCSV(file: File): Promise<AgentCSVRow[]> {
  const content = await file.text();
  const headers = [
    'id', 'uuid', 'name', 'slug', 'is_official', 
    'instruction', 'collaboration_instructions', 
    'foundation_model', 'project_id', 'source_type'
  ];
  
  return parseCSV<AgentCSVRow>(content, headers);
}

/**
 * Reads and parses the tools CSV file
 */
export async function parseToolsCSV(file: File): Promise<ToolCSVRow[]> {
  const content = await file.text();
  const headers = ['id', 'skills', 'display_skills', 'created_on', 'agent_uuid'];
  
  return parseCSV<ToolCSVRow>(content, headers);
}

/**
 * Parses the skills JSON from the tools CSV
 */
export function parseToolSkills(skillsJson: string): ToolSkillDefinition[] {
  try {
    // The skills field contains nested JSON strings, so we need to parse carefully
    const parsed = JSON.parse(skillsJson);
    
    if (Array.isArray(parsed)) {
      return parsed.map(item => {
        if (typeof item === 'string') {
          return JSON.parse(item);
        }
        return item;
      });
    } else if (typeof parsed === 'object') {
      // Single skill object
      if (typeof parsed === 'string') {
        return [JSON.parse(parsed)];
      }
      return [parsed];
    }
    
    return [];
  } catch (error) {
    console.error('Error parsing tool skills:', error);
    return [];
  }
}

/**
 * Gets all tools for a specific agent
 */
export function getAgentTools(agentUuid: string, tools: ToolCSVRow[]): ToolSkillDefinition[] {
  const agentToolRows = tools.filter(tool => tool.agent_uuid === agentUuid);
  const allTools: ToolSkillDefinition[] = [];
  
  for (const row of agentToolRows) {
    const skills = parseToolSkills(row.skills);
    allTools.push(...skills);
  }
  
  return allTools;
}

/**
 * Merges agent data from API and CSV
 */
export function mergeAgentData(
  apiAgents: NexusTeamResponse['agents'],
  csvAgents: AgentCSVRow[]
): Array<{
  apiData: NexusTeamResponse['agents'][0];
  csvData: AgentCSVRow | undefined;
}> {
  return apiAgents.map(apiAgent => {
    const csvData = csvAgents.find(csv => csv.uuid === apiAgent.uuid);
    return { apiData: apiAgent, csvData };
  });
} 