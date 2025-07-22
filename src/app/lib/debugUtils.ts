/**
 * Debug utilities for comprehensive agent and tool call tracing
 */

const DEBUG_ENABLED = process.env.NODE_ENV === 'development' || process.env.DEBUG_AGENTS === 'true';

export type DebugLevel = 'info' | 'warn' | 'error' | 'debug' | 'trace';

interface DebugContext {
  agentName?: string;
  toolName?: string;
  functionName?: string;
  timestamp: string;
  level: DebugLevel;
  [key: string]: any;
}

class DebugTracer {
  private static instance: DebugTracer;
  private startTimes: Map<string, number> = new Map();

  static getInstance(): DebugTracer {
    if (!DebugTracer.instance) {
      DebugTracer.instance = new DebugTracer();
    }
    return DebugTracer.instance;
  }

  private formatContext(context: DebugContext): string {
    const { agentName, toolName, functionName, timestamp, level, ...rest } = context;
    
    let prefix = `[${timestamp}]`;
    if (agentName) prefix += ` [Agent: ${agentName}]`;
    if (toolName) prefix += ` [Tool: ${toolName}]`;
    if (functionName) prefix += ` [Func: ${functionName}]`;
    prefix += ` [${level.toUpperCase()}]`;
    
    return prefix;
  }

  private getTimestamp(): string {
    return new Date().toISOString();
  }

  private log(level: DebugLevel, message: string, context?: Partial<DebugContext>, data?: any) {
    if (!DEBUG_ENABLED && level !== 'error') return;

    const fullContext: DebugContext = {
      timestamp: this.getTimestamp(),
      level,
      ...context
    };

    const prefix = this.formatContext(fullContext);
    const color = this.getColor(level);

    console.log(`${color}${prefix} ${message}\x1b[0m`);
    
    if (data !== undefined) {
      console.log(`${color}${prefix} Data:\x1b[0m`, 
        typeof data === 'object' ? JSON.stringify(data, null, 2) : data
      );
    }
  }

  private getColor(level: DebugLevel): string {
    switch (level) {
      case 'error': return '\x1b[31m'; // Red
      case 'warn': return '\x1b[33m'; // Yellow
      case 'info': return '\x1b[36m'; // Cyan
      case 'debug': return '\x1b[35m'; // Magenta
      case 'trace': return '\x1b[90m'; // Gray
      default: return '\x1b[0m'; // Reset
    }
  }

  // Public methods for different log levels
  info(message: string, context?: Partial<DebugContext>, data?: any) {
    this.log('info', message, context, data);
  }

  warn(message: string, context?: Partial<DebugContext>, data?: any) {
    this.log('warn', message, context, data);
  }

  error(message: string, context?: Partial<DebugContext>, data?: any) {
    this.log('error', message, context, data);
  }

  debug(message: string, context?: Partial<DebugContext>, data?: any) {
    this.log('debug', message, context, data);
  }

  trace(message: string, context?: Partial<DebugContext>, data?: any) {
    this.log('trace', message, context, data);
  }

  // Timing utilities
  startTimer(id: string): void {
    this.startTimes.set(id, Date.now());
    this.trace(`Timer started`, { functionName: id });
  }

  endTimer(id: string): number {
    const startTime = this.startTimes.get(id);
    if (!startTime) {
      this.warn(`Timer not found for id: ${id}`);
      return 0;
    }

    const duration = Date.now() - startTime;
    this.startTimes.delete(id);
    this.info(`Timer ended - Duration: ${duration}ms`, { functionName: id });
    return duration;
  }

  // Agent-specific logging
  agentEvent(agentName: string, event: string, data?: any) {
    this.info(`Agent event: ${event}`, { agentName }, data);
  }

  agentHandoff(fromAgent: string, toAgent: string, reason?: string) {
    this.info(`Agent handoff: ${fromAgent} → ${toAgent}`, 
      { agentName: fromAgent }, 
      { toAgent, reason }
    );
  }

  // Tool-specific logging
  toolStart(agentName: string, toolName: string, args: any) {
    const timerId = `${agentName}:${toolName}:${Date.now()}`;
    this.startTimer(timerId);
    this.info(`Tool execution started`, { agentName, toolName }, { arguments: args });
    return timerId;
  }

  toolEnd(timerId: string, agentName: string, toolName: string, result: any, error?: any) {
    const duration = this.endTimer(timerId);
    
    if (error) {
      this.error(`Tool execution failed (${duration}ms)`, 
        { agentName, toolName }, 
        { error: error.message || error, stack: error.stack }
      );
    } else {
      this.info(`Tool execution completed (${duration}ms)`, 
        { agentName, toolName }, 
        { result }
      );
    }
  }

  // Wrap a tool executor function with debug logging
  wrapToolExecutor<T extends (...args: any[]) => any>(
    executor: T,
    agentName: string,
    toolName: string
  ): T {
    return (async (...args: any[]) => {
      // Always log tool invocations to console for visibility
      console.log('\n==========================================');
      console.log(`[Debug Tracer] 🛠️  TOOL INVOCATION: ${toolName}`);
      console.log(`[Debug Tracer] Agent: ${agentName}`);
      console.log(`[Debug Tracer] Arguments:`, JSON.stringify(args, null, 2));
      console.log(`[Debug Tracer] Timestamp: ${new Date().toISOString()}`);
      console.log('==========================================\n');
      
      const timerId = this.toolStart(agentName, toolName, args);
      
      try {
        console.log(`[Debug Tracer] Executing tool ${toolName}...`);
        const result = await executor(...args);
        
        console.log('\n==========================================');
        console.log(`[Debug Tracer] ✅ TOOL COMPLETED: ${toolName}`);
        console.log(`[Debug Tracer] Result:`, JSON.stringify(result, null, 2));
        console.log('==========================================\n');
        
        this.toolEnd(timerId, agentName, toolName, result);
        return result;
      } catch (error) {
        console.error('\n==========================================');
        console.error(`[Debug Tracer] ❌ TOOL FAILED: ${toolName}`);
        console.error(`[Debug Tracer] Error:`, error);
        console.error('==========================================\n');
        
        this.toolEnd(timerId, agentName, toolName, null, error);
        throw error;
      }
    }) as T;
  }

  // Session-level logging
  sessionEvent(event: string, data?: any) {
    this.debug(`Session event: ${event}`, {}, data);
  }

  // Lambda-specific logging
  lambdaInvoke(functionName: string, payload: any) {
    this.info(`Lambda invocation`, { functionName }, { payload });
  }

  lambdaResponse(functionName: string, response: any, error?: any) {
    if (error) {
      this.error(`Lambda error`, { functionName }, { error });
    } else {
      this.info(`Lambda response`, { functionName }, { response });
    }
  }
}

// Export singleton instance
export const debugTracer = DebugTracer.getInstance();

// Export convenience functions
export const logAgentEvent = debugTracer.agentEvent.bind(debugTracer);
export const logAgentHandoff = debugTracer.agentHandoff.bind(debugTracer);
export const logToolStart = debugTracer.toolStart.bind(debugTracer);
export const logToolEnd = debugTracer.toolEnd.bind(debugTracer);
export const wrapToolExecutor = debugTracer.wrapToolExecutor.bind(debugTracer);
export const logSessionEvent = debugTracer.sessionEvent.bind(debugTracer);
export const logLambdaInvoke = debugTracer.lambdaInvoke.bind(debugTracer);
export const logLambdaResponse = debugTracer.lambdaResponse.bind(debugTracer); 