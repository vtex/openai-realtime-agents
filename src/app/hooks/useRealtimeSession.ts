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
    historyHandlers.handleGuardrailTripped(guardrail, item);
  };

  useEffect(() => {
    if (sessionRef.current) {
      debugTracer.info(`Setting up event listeners for session`, {});
      
      // Log server errors
      sessionRef.current.on("error", (...args: any[]) => {
        debugTracer.error(`Session error`, {}, args[0]);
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
      
      // Additional debug events
      sessionRef.current.on("agent_response_start", (agent: any) => {
        debugTracer.agentEvent(agent?.name || 'unknown', 'response_start');
      });
      
      sessionRef.current.on("agent_response_end", (agent: any) => {
        debugTracer.agentEvent(agent?.name || 'unknown', 'response_end');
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

      try {
        await sessionRef.current.connect({ apiKey: ek });
        debugTracer.info(`Successfully connected to realtime session`, {});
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
    sessionRef.current!.sendUserText(text);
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
