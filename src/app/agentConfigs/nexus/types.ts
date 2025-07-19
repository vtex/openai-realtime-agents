// Types for Nexus API responses

export interface NexusSkill {
  icon: string;
  name: string;
  agent: string;
  unique_name: string;
}

export interface NexusAgent {
  uuid: string;
  id: string;
  name: string;
  skills: NexusSkill[];
  is_official: boolean;
  description: string;
}

export interface NexusManager {
  external_id: string;
}

export interface NexusTeamResponse {
  manager: NexusManager;
  agents: NexusAgent[];
}

// Types for CSV data
export interface AgentCSVRow {
  id: string;
  uuid: string;
  name: string;
  slug: string;
  is_official: string;
  instruction: string;
  collaboration_instructions: string;
  foundation_model: string;
  project_id: string;
  source_type: string;
}

export interface ToolParameter {
  type: string;
  required?: boolean;
  description?: string;
  enum?: string[];
  pattern?: string;
  items?: {
    type: string;
  };
}

export interface ToolFunction {
  name: string;
  parameters: Array<{
    [key: string]: ToolParameter;
  }>;
  requireConfirmation: string;
}

export interface ToolFunctionSchema {
  functions: ToolFunction[];
}

export interface ToolActionGroupExecutor {
  lambda: string;
}

export interface ToolSkillDefinition {
  functionSchema: ToolFunctionSchema;
  actionGroupName: string;
  actionGroupExecutor: ToolActionGroupExecutor;
}

export interface ToolCSVRow {
  id: string;
  skills: string; // JSON string containing array of ToolSkillDefinition
  display_skills: string; // JSON string
  created_on: string;
  agent_uuid: string;
}

// Configuration types
export interface NexusConfig {
  projectUuid: string;
  bearerToken: string;
  agentsCSV?: File;
  toolsCSV?: File;
} 