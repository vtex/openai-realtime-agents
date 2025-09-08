import { useCallback, useRef, useState, useEffect } from 'react';
import {
  RealtimeSession,
  RealtimeAgent,
  OpenAIRealtimeWebRTC,
} from '@openai/agents/realtime';

import { audioFormatForCodec, applyCodecPreferences } from '../lib/codecUtils';
import { useEvent } from '../contexts/EventContext';
import { useHandleSessionHistory } from './useHandleSessionHistory';
import { SessionStatus } from '../types';
import { debugTracer } from '../lib/debugUtils';

export interface RealtimeSessionCallbacks {
  onConnectionChange?: (status: SessionStatus) => void;
  onAgentHandoff?: (agentName: string) => void;
}

export interface ConnectOptions {
  getEphemeralKey: () => Promise<string>;
  initialAgents: RealtimeAgent[];
  audioElement?: HTMLAudioElement;
  extraContext?: Record<string, any>;
  outputGuardrails?: any[];
}

export function useRealtimeSession(callbacks: RealtimeSessionCallbacks = {}) {
  const sessionRef = useRef<RealtimeSession | null>(null);
  const [status, setStatus] = useState<
    SessionStatus
  >('DISCONNECTED');
  const { logClientEvent } = useEvent();

  const updateStatus = useCallback(
    (s: SessionStatus) => {
      setStatus(s);
      callbacks.onConnectionChange?.(s);
      logClientEvent({}, s);
      debugTracer.sessionEvent(`Session status changed: ${s}`);
    },
    [callbacks],
  );

  const { logServerEvent } = useEvent();

  const historyHandlers = useHandleSessionHistory().current;

  function handleTransportEvent(event: any) {
    debugTracer.trace(`Transport event received`, {}, { type: event.type, event });
    
    // Log function-related events for debugging
    if (event.type && event.type.includes('function')) {
      console.log('[Transport Event - Function Related]', {
        type: event.type,
        name: event.name,
        functionName: event.function_name,
        callId: event.call_id,
        hasArguments: !!event.arguments,
        eventKeys: Object.keys(event),
        fullEvent: event
      });
    }
    
    // Handle additional server events that aren't managed by the session
    switch (event.type) {
      case "conversation.item.input_audio_transcription.completed": {
        debugTracer.debug(`Audio transcription completed`, {}, event);
        historyHandlers.handleTranscriptionCompleted(event);
        break;
      }
      case "response.audio_transcript.done": {
        debugTracer.debug(`Response transcript done`, {}, event);
        historyHandlers.handleTranscriptionCompleted(event);
        break;
      }
      case "response.audio_transcript.delta": {
        debugTracer.trace(`Response transcript delta`, {}, event);
        historyHandlers.handleTranscriptionDelta(event);
        break;
      }
      default: {
        logServerEvent(event);
        break;
      } 
    }
  }

  const codecParamRef = useRef<string>(
    (typeof window !== 'undefined'
      ? (new URLSearchParams(window.location.search).get('codec') ?? 'opus')
      : 'opus')
      .toLowerCase(),
  );

  // Wrapper to pass current codec param
  const applyCodec = useCallback(
    (pc: RTCPeerConnection) => applyCodecPreferences(pc, codecParamRef.current),
    [],
  );

  const handleAgentHandoff = (item: any) => {
    const history = item.context.history;
    const lastMessage = history[history.length - 1];
    const agentName = lastMessage.name.split("transfer_to_")[1];
    
    debugTracer.agentHandoff(item.agent?.name || 'unknown', agentName, lastMessage.content);
    debugTracer.debug(`Agent handoff details`, {}, { 
      fromAgent: item.agent?.name,
      toAgent: agentName,
      history: history.length,
      lastMessage
    });
    
    // Debug log tool availability during handoff
    const currentSession = sessionRef.current;
    const currentAgent = (currentSession as any)?.agent;
    const newAgent = currentAgent?.handoffs?.find((h: any) => h.name === agentName);
    
    console.log('[Agent Handoff] Tool availability check:', {
      fromAgent: currentAgent?.name,
      fromAgentTools: (currentAgent?.tools || []).map((t: any) => t.name),
      toAgent: agentName,
      toAgentTools: (newAgent?.tools || []).map((t: any) => t.name),
      toAgentFound: !!newAgent,
      sessionState: !!currentSession
    });
    
    callbacks.onAgentHandoff?.(agentName);
  };

  // Enhanced tool event handlers
  const handleAgentToolStart = (details: any, agent: any, functionCall: any) => {
    debugTracer.agentEvent(agent?.name || 'unknown', 'tool_start', {
      toolName: functionCall?.name,
      args: functionCall?.arguments,
      details
    });
    historyHandlers.handleAgentToolStart(details, agent, functionCall);
  };

  const handleAgentToolEnd = (details: any, agent: any, functionCall: any, result: any) => {
    debugTracer.agentEvent(agent?.name || 'unknown', 'tool_end', {
      toolName: functionCall?.name,
      result,
      details
    });
    historyHandlers.handleAgentToolEnd(details, agent, functionCall, result);
  };

  const handleHistoryUpdated = (history: any) => {
    debugTracer.trace(`History updated`, {}, { itemCount: history?.length });
    historyHandlers.handleHistoryUpdated(history);
  };

  const handleHistoryAdded = (item: any) => {
    debugTracer.debug(`History item added`, {}, { 
      type: item?.type,
      role: item?.role,
      name: item?.name
    });
    historyHandlers.handleHistoryAdded(item);
  };

  const handleGuardrailTripped = (guardrail: any, item: any) => {
    debugTracer.warn(`Guardrail tripped`, {}, { guardrail, item });
    historyHandlers.handleGuardrailTripped(guardrail, item, null);
  };

  useEffect(() => {
    if (sessionRef.current) {
      debugTracer.info(`Setting up event listeners for session`, {});
      
      // Log server errors
      sessionRef.current.on("error", (...args: any[]) => {
        debugTracer.error(`Session error`, {}, args[0]);
        
        // Enhanced logging for tool-related errors
        if (args[0] && typeof args[0] === 'object' && args[0].message) {
          const errorMessage = args[0].message;
          
          // Check for tool not found errors
          if (errorMessage.includes('Tool') && errorMessage.includes('not found')) {
            // Extract tool name from error message
            const toolNameMatch = errorMessage.match(/Tool\s+(\S+)\s+not found/);
            const toolName = toolNameMatch ? toolNameMatch[1] : 'unknown';
            
            // Get current session state
            const currentSession = sessionRef.current;
            const currentAgent = (currentSession as any)?.agent;
            const availableTools = currentAgent?.tools || [];
            
            console.error('[Session Error] TOOL NOT FOUND - Detailed Debug Information:', {
              // Error details
              errorMessage: errorMessage,
              toolNotFound: toolName,
              errorObject: args[0],
              
              // Current agent information
              currentAgentName: currentAgent?.name || 'NO_AGENT',
              currentAgentId: currentAgent?.id || 'NO_ID',
              currentAgentType: currentAgent?.constructor?.name || 'UNKNOWN_TYPE',
              
              // Available tools on current agent
              availableToolCount: availableTools.length,
              availableToolNames: availableTools.map((t: any) => t.name),
              availableToolsDetails: availableTools.map((t: any) => ({
                name: t.name,
                type: typeof t,
                hasExecute: !!(t as any).execute,
                description: t.description
              })),
              
              // Session state
              sessionConnected: !!currentSession,
              sessionTransportType: currentSession?.transport?.constructor?.name,
              sessionModelConfig: (currentSession as any)?.config,
              
              // Check if this might be a handoff issue
              possibleHandoffIssue: currentAgent?.handoffs?.map((h: any) => ({
                name: h.name,
                tools: h.tools?.length || 0
              })),
              
              // Full session dump for deep debugging
              sessionKeys: currentSession ? Object.keys(currentSession) : [],
              agentKeys: currentAgent ? Object.keys(currentAgent) : [],
              
              // Stack trace for context
              stackTrace: new Error().stack
            });
            
            // Additional check: Log if the tool might exist on a different agent
            if (currentAgent?.handoffs) {
              for (const handoffAgent of currentAgent.handoffs) {
                const handoffTools = (handoffAgent as any)?.tools || [];
                const hasToolOnHandoff = handoffTools.some((t: any) => t.name === toolName);
                if (hasToolOnHandoff) {
                  console.error(`[Session Error] WARNING: Tool "${toolName}" exists on handoff agent "${handoffAgent.name}" but not on current agent "${currentAgent.name}"`);
                }
              }
            }
          }
          
          // Log other types of errors with context
          else {
            console.error('[Session Error] Non-tool error occurred:', {
              errorMessage: errorMessage,
              errorObject: args[0],
              currentAgent: (sessionRef.current as any)?.agent?.name,
              sessionState: sessionRef.current ? 'connected' : 'disconnected'
            });
          }
        }
        
        logServerEvent({
          type: "error",
          message: args[0],
        });
      });

      // history events
      sessionRef.current.on("agent_handoff", handleAgentHandoff);
      sessionRef.current.on("agent_tool_start", handleAgentToolStart);
      sessionRef.current.on("agent_tool_end", handleAgentToolEnd);
      sessionRef.current.on("history_updated", handleHistoryUpdated);
      sessionRef.current.on("history_added", handleHistoryAdded);
      sessionRef.current.on("guardrail_tripped", handleGuardrailTripped);

      // additional transport events
      sessionRef.current.on("transport_event", handleTransportEvent);
      
      // Debug function call attempts
      sessionRef.current.on("transport_event", (event: any) => {
        // Log function call start to capture the function name
        if (event.type === "response.function_call.start") {
          const functionName = event.name || 'unknown';
          const currentSession = sessionRef.current;
          const currentAgent = (currentSession as any)?.agent;
          const availableTools = currentAgent?.tools || [];
          
          console.log('[Function Call Start] Tool invocation started:', {
            functionName: functionName,
            callId: event.call_id,
            eventType: event.type,
            currentAgent: currentAgent?.name || 'NO_AGENT',
            isToolAvailable: availableTools.some((t: any) => t.name === functionName),
            availableTools: availableTools.map((t: any) => t.name),
            eventDetails: event,
            // Debug session structure
            sessionStructure: {
              hasSession: !!currentSession,
              sessionKeys: currentSession ? Object.keys(currentSession) : [],
              hasAgent: !!currentAgent,
              agentFromSession: !!(currentSession as any)?.agent
            }
          });
          
          // Warn if tool is not available
          if (!availableTools.some((t: any) => t.name === functionName)) {
            console.error(`[Function Call Warning] Tool "${functionName}" is NOT available on agent "${currentAgent?.name || 'NO_AGENT'}". This will likely cause an error.`);
          }
        }
        
        // Also log when arguments are done to see the full call details
        if (event.type === "response.function_call_arguments.done") {
          console.log('[Function Call Arguments] Function call arguments completed:', {
            callId: event.call_id,
            arguments: event.arguments,
            eventType: event.type,
            itemId: event.item_id,
            eventId: event.event_id,
            // Try to get function name from any available field
            possibleFunctionName: event.name || event.function_name || event.function || 'unknown',
            fullEvent: event
          });
        }
        
        // Log the actual function call execution
        if (event.type === "function_call" || event.type === "response.function_call") {
          console.log('[Function Call Event] Function call event detected:', {
            type: event.type,
            name: event.name,
            functionName: event.function_name,
            fullEvent: event
          });
        }
      });

    }
  }, [sessionRef.current]);

  const connect = useCallback(
    async ({
      getEphemeralKey,
      initialAgents,
      audioElement,
      extraContext,
      outputGuardrails,
    }: ConnectOptions) => {
      if (sessionRef.current) return; // already connected

      debugTracer.info(`Connecting to realtime session`, {}, {
        agentCount: initialAgents.length,
        agents: initialAgents.map(a => a.name),
        hasGuardrails: !!outputGuardrails?.length
      });

      updateStatus('CONNECTING');

      const ek = await getEphemeralKey();
      const rootAgent = initialAgents[0];

      debugTracer.debug(`Root agent selected: ${rootAgent.name}`, { agentName: rootAgent.name });

      // This lets you use the codec selector in the UI to force narrow-band (8 kHz) codecs to
      //  simulate how the voice agent sounds over a PSTN/SIP phone call.
      const codecParam = codecParamRef.current;
      const audioFormat = audioFormatForCodec(codecParam);

      debugTracer.debug(`Audio configuration`, {}, { codec: codecParam, format: audioFormat });

      sessionRef.current = new RealtimeSession(rootAgent, {
        transport: new OpenAIRealtimeWebRTC({
          audioElement,
          // Set preferred codec before offer creation
          changePeerConnection: async (pc: RTCPeerConnection) => {
            debugTracer.trace(`Configuring peer connection`, {}, { codec: codecParam });
            applyCodec(pc);
            return pc;
          },
        }),
        model: 'gpt-4o-realtime-preview-2025-06-03',
        config: {
          inputAudioFormat: audioFormat,
          outputAudioFormat: audioFormat,
          inputAudioTranscription: {
            model: 'gpt-4o-mini-transcribe',
          },
        },
        outputGuardrails: outputGuardrails ?? [],
        context: extraContext ?? {},
      });
      
      // Debug log the session creation and tool registration
      console.log('[Session Creation] New RealtimeSession created with agent tools:', {
        agentName: rootAgent.name,
        agentTools: (rootAgent as any).tools?.map((t: any) => ({
          name: t.name,
          type: typeof t,
          hasExecute: !!(t as any).execute,
          description: t.description
        })) || [],
        toolCount: (rootAgent as any).tools?.length || 0,
        handoffAgents: (rootAgent as any).handoffs?.map((h: any) => ({
          name: h.name,
          toolCount: h.tools?.length || 0
        })) || [],
        sessionType: sessionRef.current?.constructor?.name,
        sessionKeys: Object.keys(sessionRef.current || {})
      });

      try {
        await sessionRef.current.connect({ apiKey: ek });
        debugTracer.info(`Successfully connected to realtime session`, {});
        
        // Debug: Check session state after connection
        console.log('[Session Connected] Verifying session state:', {
          sessionExists: !!sessionRef.current,
          sessionType: sessionRef.current?.constructor?.name,
          hasAgent: !!(sessionRef.current as any)?.agent,
          agentName: (sessionRef.current as any)?.agent?.name,
          agentTools: (sessionRef.current as any)?.agent?.tools?.map((t: any) => t.name) || [],
          sessionKeys: sessionRef.current ? Object.keys(sessionRef.current) : [],
          // Try to find agent in different places
          possibleAgentLocations: {
            directAgent: !!(sessionRef.current as any)?.agent,
            rootAgent: !!(sessionRef.current as any)?.rootAgent,
            currentAgent: !!(sessionRef.current as any)?.currentAgent,
            _agent: !!(sessionRef.current as any)?._agent,
            agentInTransport: !!(sessionRef.current as any)?.transport?.agent,
          }
        });
        
        // If we can't find the agent, let's look deeper
        if (!(sessionRef.current as any)?.agent) {
          console.log('[Session Connected] Agent not found at expected location, inspecting session:', sessionRef.current);
        }
        
        updateStatus('CONNECTED');
      } catch (error) {
        debugTracer.error(`Failed to connect to realtime session`, {}, error);
        throw error;
      }
    },
    [callbacks, updateStatus],
  );

  const disconnect = useCallback(() => {
    debugTracer.info(`Disconnecting from realtime session`, {});
    sessionRef.current?.close();
    sessionRef.current = null;
    updateStatus('DISCONNECTED');
  }, [updateStatus]);

  const assertconnected = () => {
    if (!sessionRef.current) {
      debugTracer.error(`Attempted operation on disconnected session`, {});
      throw new Error('RealtimeSession not connected');
    }
  };

  /* ----------------------- message helpers ------------------------- */

  const interrupt = useCallback(() => {
    debugTracer.debug(`Interrupting current response`, {});
    sessionRef.current?.interrupt();
  }, []);
  
  const sendUserText = useCallback((text: string) => {
    assertconnected();
    debugTracer.info(`Sending user text`, {}, { text });
    // Use the transport to send the text as an event
    sessionRef.current!.transport.sendEvent({
      type: 'conversation.item.create',
      item: {
        type: 'message',
        role: 'user',
        content: [
          {
            type: 'input_text',
            text: text
          }
        ]
      }
    } as any);
    sessionRef.current!.transport.sendEvent({ type: 'response.create' } as any);
  }, []);

  const sendEvent = useCallback((ev: any) => {
    assertconnected();
    debugTracer.trace(`Sending event`, {}, { type: ev.type, event: ev });
    sessionRef.current?.transport.sendEvent(ev);
  }, []);

  const mute = useCallback((m: boolean) => {
    assertconnected();
    debugTracer.debug(`${m ? 'Muting' : 'Unmuting'} audio`, {});
    sessionRef.current?.mute(m);
  }, []);

  const pushToTalkStart = useCallback(() => {
    if (!sessionRef.current) return;
    debugTracer.debug(`Starting push-to-talk`, {});
    sessionRef.current.transport.sendEvent({ type: 'input_audio_buffer.clear' } as any);
  }, []);

  const pushToTalkStop = useCallback(() => {
    if (!sessionRef.current) return;
    debugTracer.debug(`Stopping push-to-talk`, {});
    sessionRef.current.transport.sendEvent({ type: 'input_audio_buffer.commit' } as any);
    sessionRef.current.transport.sendEvent({ type: 'response.create' } as any);
  }, []);

  return {
    status,
    connect,
    disconnect,
    sendUserText,
    sendEvent,
    mute,
    pushToTalkStart,
    pushToTalkStop,
    interrupt,
  } as const;
}
