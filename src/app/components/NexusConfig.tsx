import React, { useState, useRef } from 'react';
import { NexusConfig } from '../agentConfigs/nexus/types';

interface NexusConfigProps {
  onConfigSubmit: (config: NexusConfig) => void;
  isLoading?: boolean;
}

export default function NexusConfigComponent({ onConfigSubmit, isLoading }: NexusConfigProps) {
  const [projectUuid, setProjectUuid] = useState('');
  const [bearerToken, setBearerToken] = useState('');
  const [showToken, setShowToken] = useState(false);
  
  const agentsFileRef = useRef<HTMLInputElement>(null);
  const toolsFileRef = useRef<HTMLInputElement>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    
    const config: NexusConfig = {
      projectUuid,
      bearerToken,
      agentsCSV: agentsFileRef.current?.files?.[0],
      toolsCSV: toolsFileRef.current?.files?.[0]
    };
    
    onConfigSubmit(config);
  };

  const isValid = projectUuid && bearerToken && 
                  agentsFileRef.current?.files?.[0] && 
                  toolsFileRef.current?.files?.[0];

  return (
    <div className="max-w-2xl mx-auto p-6 bg-white rounded-lg shadow-md">
      <h2 className="text-2xl font-bold mb-6 text-gray-800">Nexus Configuration</h2>
      
      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Project UUID Input */}
        <div>
          <label htmlFor="projectUuid" className="block text-sm font-medium text-gray-700 mb-2">
            Project UUID
          </label>
          <input
            id="projectUuid"
            type="text"
            value={projectUuid}
            onChange={(e) => setProjectUuid(e.target.value)}
            placeholder="Enter your Nexus project UUID"
            className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            disabled={isLoading}
            required
          />
        </div>

        {/* Bearer Token Input */}
        <div>
          <label htmlFor="bearerToken" className="block text-sm font-medium text-gray-700 mb-2">
            Bearer Token
          </label>
          <div className="relative">
            <input
              id="bearerToken"
              type={showToken ? 'text' : 'password'}
              value={bearerToken}
              onChange={(e) => setBearerToken(e.target.value)}
              placeholder="Enter your Nexus bearer token"
              className="w-full px-3 py-2 pr-10 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              disabled={isLoading}
              required
            />
            <button
              type="button"
              onClick={() => setShowToken(!showToken)}
              className="absolute inset-y-0 right-0 pr-3 flex items-center text-gray-500 hover:text-gray-700"
            >
              {showToken ? (
                <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21" />
                </svg>
              ) : (
                <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                </svg>
              )}
            </button>
          </div>
        </div>

        {/* Agents CSV File Input */}
        <div>
          <label htmlFor="agentsFile" className="block text-sm font-medium text-gray-700 mb-2">
            Agents CSV File
          </label>
          <input
            id="agentsFile"
            ref={agentsFileRef}
            type="file"
            accept=".csv"
            className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent file:mr-4 file:py-2 file:px-4 file:rounded-md file:border-0 file:text-sm file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100"
            disabled={isLoading}
            required
          />
          <p className="mt-1 text-sm text-gray-500">
            Upload the agents.csv file containing agent definitions
          </p>
        </div>

        {/* Tools CSV File Input */}
        <div>
          <label htmlFor="toolsFile" className="block text-sm font-medium text-gray-700 mb-2">
            Tools CSV File
          </label>
          <input
            id="toolsFile"
            ref={toolsFileRef}
            type="file"
            accept=".csv"
            className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent file:mr-4 file:py-2 file:px-4 file:rounded-md file:border-0 file:text-sm file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100"
            disabled={isLoading}
            required
          />
          <p className="mt-1 text-sm text-gray-500">
            Upload the agent_tools.csv file containing tool definitions
          </p>
        </div>

        {/* Submit Button */}
        <button
          type="submit"
          disabled={!isValid || isLoading}
          className={`w-full py-3 px-4 rounded-md font-medium transition-colors ${
            isValid && !isLoading
              ? 'bg-blue-600 text-white hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2'
              : 'bg-gray-300 text-gray-500 cursor-not-allowed'
          }`}
        >
          {isLoading ? (
            <span className="flex items-center justify-center">
              <svg className="animate-spin -ml-1 mr-3 h-5 w-5 text-white" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
              </svg>
              Loading agents...
            </span>
          ) : (
            'Load Nexus Agents'
          )}
        </button>
      </form>

      {/* Instructions */}
      <div className="mt-8 p-4 bg-gray-50 rounded-md">
        <h3 className="text-sm font-semibold text-gray-700 mb-2">Instructions:</h3>
        <ul className="text-sm text-gray-600 space-y-1 list-disc list-inside">
          <li>Enter your Nexus project UUID</li>
          <li>Provide your bearer token for authentication</li>
          <li>Upload the agents.csv file with agent definitions</li>
          <li>Upload the agent_tools.csv file with tool definitions</li>
          <li>Click &ldquo;Load Nexus Agents&rdquo; to initialize the system</li>
        </ul>
      </div>
    </div>
  );
} 