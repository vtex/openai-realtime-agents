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
  let currentObject: any = {};
  let currentHeaderIndex = 0;
  let inQuotes = false;
  let buffer = '';

  function finalizeCell() {
    if (currentHeaderIndex < headers.length) {
      const header = headers[currentHeaderIndex];
      // Trim whitespace and carriage returns from all values
      const value = buffer.trim().replace(/\r$/, '');
      currentObject[header] = value;
    }
    buffer = '';
    currentHeaderIndex++;
  }

  function finalizeRow() {
    if (Object.keys(currentObject).length > 0) {
      // Fill in any missing headers with empty strings
      for (let i = currentHeaderIndex; i < headers.length; i++) {
        if (!currentObject[headers[i]]) {
          currentObject[headers[i]] = '';
        }
      }
      results.push(currentObject as T);
    }
    currentObject = {};
    currentHeaderIndex = 0;
  }
  
  // A more robust CSV parsing logic that handles multiline fields and escaped quotes
  let content = csvContent.trim();
  // Normalize line endings to \n
  content = content.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const linesAndNewlines = content.split(/(\n)/);

  // Skip header line - assuming first line is header and we ignore it
  let firstLine = true;
  if(linesAndNewlines[0] && linesAndNewlines[0].startsWith(headers[0])){
    linesAndNewlines.splice(0, 2); 
  }

  for (const part of linesAndNewlines) {
    if (firstLine) {
      if (part !== '\n') {
        // Still on header line, skip content
      } else {
        firstLine = false;
      }
      continue;
    }

    if (!inQuotes && part === '\n') {
      finalizeCell();
      finalizeRow();
      continue;
    }

    for (let i = 0; i < part.length; i++) {
      const char = part[i];

      if (char === '"') {
        if (inQuotes && i + 1 < part.length && part[i + 1] === '"') {
          buffer += '"';
          i++; // Skip next quote
        } else {
          inQuotes = !inQuotes;
        }
      } else if (char === ',' && !inQuotes) {
        finalizeCell();
      } else {
        buffer += char;
      }
    }
  }

  // Finalize any remaining buffer
  if (buffer.length > 0) {
    finalizeCell();
  }
  if (Object.keys(currentObject).length > 0) {
    finalizeRow();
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
  
  const result = parseCSV<AgentCSVRow>(content, headers);
  console.log(`[parseAgentsCSV] Parsed ${result.length} agents from CSV`);
  result.forEach(agent => {
    console.log(`[parseAgentsCSV] Agent: ${agent.name} (UUID: ${agent.uuid})`);
  });
  
  return result;
}

/**
 * Reads and parses the tools CSV file
 */
export async function parseToolsCSV(file: File): Promise<ToolCSVRow[]> {
  const content = await file.text();
  const headers = ['id', 'skills', 'display_skills', 'created_on', 'agent_uuid'];
  
  const result = parseCSV<ToolCSVRow>(content, headers);
  console.log(`[parseToolsCSV] Parsed ${result.length} tool rows from CSV`);
  result.forEach((tool, index) => {
    // Limit log length for skills
    const skillsPreview = tool.skills.substring(0, 100);
    console.log(`[parseToolsCSV] Tool row ${index}: agent_uuid = ${tool.agent_uuid}, id = ${tool.id}, skills = ${skillsPreview}...`);
  });
  
  return result;
}

/**
 * Parses the skills JSON from the tools CSV
 */
export function parseToolSkills(skillsJson: string): ToolSkillDefinition[] {
  if (!skillsJson || skillsJson.trim() === '') {
    return [];
  }

  console.log('[parseToolSkills] Raw input length:', skillsJson.length);
  console.log('[parseToolSkills] First 300 chars:', skillsJson.substring(0, 300));
  
  const skills: ToolSkillDefinition[] = [];
  
  // This regex finds JSON objects that are quoted strings within the main string.
  // e.g., `"{...}"` from a larger string like `"{...}","{...}"`
  const jsonStringsRegex = /"({(?:[^"\\]|\\.)*})"/g;
  let match;
  const potentialJsons: string[] = [];

  while ((match = jsonStringsRegex.exec(skillsJson)) !== null) {
    // match[1] is the captured group, which is the JSON content inside the quotes
    potentialJsons.push(match[1]);
  }
  
  // If regex doesn't find anything, the whole string might be the (malformed) content
  if (potentialJsons.length === 0) {
     // It might be in the format `{"{...}"}`
    if (skillsJson.startsWith('{"{') && skillsJson.endsWith('}"}')) {
       let extracted = skillsJson.substring(2, skillsJson.length - 2);
       extracted = extracted.replace(/\\"/g, '"');
       potentialJsons.push(extracted);
    } else {
      potentialJsons.push(skillsJson);
    }
  }

  for (let jsonStr of potentialJsons) {
    try {
      // The string might have escaped quotes, so we need to unescape them
      const cleanJsonStr = jsonStr.replace(/\\"/g, '"');
      const parsed = JSON.parse(cleanJsonStr);
      
      if (parsed && parsed.functionSchema) {
        skills.push(parsed);
        console.log('[parseToolSkills] Successfully parsed skill:', parsed.actionGroupName || 'unnamed');
      }
    } catch (e) {
      console.error('[parseToolSkills] Failed to parse skill part:', e);
      console.error('[parseToolSkills] Part content:', jsonStr.substring(0, 200));
    }
  }

  if (skills.length === 0) {
    console.error('[parseToolSkills] No valid skills found in input');
    console.error('[parseToolSkills] Input preview:', skillsJson.substring(0, 500));
  } else {
    console.log('[parseToolSkills] Successfully parsed', skills.length, 'skills');
  }

  return skills;
}

/**
 * Gets all tools for a specific agent
 */
export function getAgentTools(agentUuid: string, tools: ToolCSVRow[]): ToolSkillDefinition[] {
  // Clean the incoming UUID
  const cleanAgentUuid = agentUuid.trim();
  
  console.log(`[getAgentTools] Looking for tools for agent UUID: ${cleanAgentUuid}`);
  console.log(`[getAgentTools] Total tool rows in CSV: ${tools.length}`);
  
  // Check if this specific UUID exists in the CSV (with or without \r)
  const hasExactMatch = tools.some(t => t.agent_uuid === cleanAgentUuid);
  const hasMatchWithCR = tools.some(t => t.agent_uuid === cleanAgentUuid + '\r');
  const hasMatchAfterTrim = tools.some(t => t.agent_uuid.trim().replace(/\r$/, '') === cleanAgentUuid);
  
  console.log(`[getAgentTools] UUID search results:`);
  console.log(`  - Exact match: ${hasExactMatch}`);
  console.log(`  - Match with \\r: ${hasMatchWithCR}`);
  console.log(`  - Match after trim: ${hasMatchAfterTrim}`);
  
  // Log all unique agent UUIDs in the tools (first 5 for brevity)
  const uniqueAgentUuids = [...new Set(tools.map(t => t.agent_uuid))];
  console.log(`[getAgentTools] Sample agent UUIDs in tools CSV (first 5):`, uniqueAgentUuids.slice(0, 5));
  console.log(`[getAgentTools] Total unique agent UUIDs: ${uniqueAgentUuids.length}`);
  
  const agentToolRows = tools.filter(tool => {
    // Clean the UUID from CSV as well
    const cleanToolUuid = tool.agent_uuid.trim().replace(/\r$/, '');
    const matches = cleanToolUuid === cleanAgentUuid;
    if (matches) {
      console.log(`[getAgentTools] Found matching tool row for agent ${cleanAgentUuid}:`, tool.id);
    }
    return matches;
  });
  
  console.log(`[getAgentTools] Found ${agentToolRows.length} tool rows for agent ${cleanAgentUuid}`);
  
  const allTools: ToolSkillDefinition[] = [];
  
  for (const row of agentToolRows) {
    console.log(`[getAgentTools] Parsing skills for row ${row.id}`);
    console.log(`[getAgentTools] Skills JSON preview:`, row.skills.substring(0, 100) + '...');
    
    const skills = parseToolSkills(row.skills);
    console.log(`[getAgentTools] Parsed ${skills.length} skills from row ${row.id}`);
    
    allTools.push(...skills);
  }
  
  console.log(`[getAgentTools] Total tools found for agent ${cleanAgentUuid}: ${allTools.length}`);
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