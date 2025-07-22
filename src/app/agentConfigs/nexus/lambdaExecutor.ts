import { LambdaClient, InvokeCommand } from "@aws-sdk/client-lambda";
import { debugTracer } from '../../lib/debugUtils';

// Initialize Lambda client with credentials from environment
const lambdaClient = new LambdaClient({ 
  region: process.env.AWS_REGION || "us-east-1",
  credentials: process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY ? {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
    sessionToken: process.env.AWS_SESSION_TOKEN, // Add support for temporary credentials
  } : undefined,
  // If credentials are not provided, the SDK will use the default credential provider chain
  // which includes environment variables, AWS profile, EC2 instance metadata, etc.
});

// Log AWS configuration on startup
console.log('[Lambda Executor] AWS Configuration:');
console.log('[Lambda Executor] - Region:', process.env.AWS_REGION || "us-east-1");
console.log('[Lambda Executor] - Access Key ID exists:', !!process.env.AWS_ACCESS_KEY_ID);
console.log('[Lambda Executor] - Secret Key exists:', !!process.env.AWS_SECRET_ACCESS_KEY);
console.log('[Lambda Executor] - Session Token exists:', !!process.env.AWS_SESSION_TOKEN);

/**
 * Invokes a Lambda function with the given parameters
 * @param lambdaArn - The ARN of the Lambda function to invoke
 * @param parameters - The parameters to pass to the Lambda function
 * @returns The response from the Lambda function
 */
export async function invokeLambda(
  lambdaArn: string,
  parameters: Record<string, any>
): Promise<any> {
  const timerId = `lambda-invoke-${Date.now()}`;
  debugTracer.startTimer(timerId);
  
  // Always log Lambda invocations to console for visibility
  console.log('\n========================================');
  console.log('[Lambda Executor] 🚀 LAMBDA INVOCATION STARTING');
  console.log('[Lambda Executor] ARN:', lambdaArn);
  console.log('[Lambda Executor] Parameters:', JSON.stringify(parameters, null, 2));
  console.log('[Lambda Executor] Timestamp:', new Date().toISOString());
  console.log('========================================\n');
  
  debugTracer.info('[Lambda Executor] Starting Lambda invocation', 
    { functionName: lambdaArn }, 
    { arn: lambdaArn, parameters }
  );
  
  try {
    // Extract function name from ARN
    const functionName = lambdaArn.split(':').pop() || lambdaArn;
    console.log('[Lambda Executor] Extracted function name:', functionName);
    debugTracer.debug('[Lambda Executor] Extracted function name', 
      { functionName }, 
      { extractedName: functionName }
    );
    
    // Prepare payload in the expected format
    const payload = {
      parameters: Object.entries(parameters).map(([name, value]) => ({
        name,
        type: typeof value,
        value
      }))
    };
    
    console.log('[Lambda Executor] Payload being sent:', JSON.stringify(payload, null, 2));
    debugTracer.trace('[Lambda Executor] Prepared payload', 
      { functionName }, 
      payload
    );

    const command = new InvokeCommand({
      FunctionName: functionName,
      InvocationType: "RequestResponse",
      Payload: Buffer.from(JSON.stringify(payload))
    });

    console.log('[Lambda Executor] Invoking Lambda function...');
    debugTracer.info('[Lambda Executor] Sending command to AWS Lambda', { functionName });
    
    const startTime = Date.now();
    const response = await lambdaClient.send(command);
    const duration = Date.now() - startTime;
    
    console.log('[Lambda Executor] ✅ Lambda invocation completed');
    console.log('[Lambda Executor] Duration:', duration, 'ms');
    console.log('[Lambda Executor] Status Code:', response.StatusCode);
    console.log('[Lambda Executor] Function Error:', response.FunctionError || 'None');
    
    debugTracer.debug('[Lambda Executor] Response received', 
      { functionName }, 
      { 
        statusCode: response.StatusCode,
        functionError: response.FunctionError,
        logResult: response.LogResult,
        duration
      }
    );
    
    if (response.Payload) {
      const payloadString = new TextDecoder().decode(response.Payload);
      console.log('[Lambda Executor] Raw response payload:', payloadString);
      debugTracer.trace('[Lambda Executor] Raw response payload', { functionName }, { raw: payloadString });
      
      try {
        const result = JSON.parse(payloadString);
        console.log('[Lambda Executor] Parsed response:', JSON.stringify(result, null, 2));
        debugTracer.debug('[Lambda Executor] Parsed response', { functionName }, result);
        
        // Parse the response structure based on the example
        if (result.response?.functionResponse?.responseBody?.TEXT?.body) {
          const finalResult = JSON.parse(result.response.functionResponse.responseBody.TEXT.body);
          console.log('\n========================================');
          console.log('[Lambda Executor] 🎯 FINAL RESULT:');
          console.log(JSON.stringify(finalResult, null, 2));
          console.log('========================================\n');
          
          debugTracer.info('[Lambda Executor] Final parsed result', 
            { functionName }, 
            finalResult
          );
          debugTracer.lambdaResponse(functionName, finalResult);
          debugTracer.endTimer(timerId);
          return finalResult;
        }
        
        // Fallback to direct result if structure is different
        console.log('[Lambda Executor] ⚠️  Using direct result (non-standard response structure)');
        console.log('[Lambda Executor] Result:', JSON.stringify(result, null, 2));
        debugTracer.warn('[Lambda Executor] Using direct result (non-standard structure)', 
          { functionName },
          result
        );
        debugTracer.lambdaResponse(functionName, result);
        debugTracer.endTimer(timerId);
        return result;
      } catch (parseError) {
        console.error('[Lambda Executor] ❌ Error parsing response:', parseError);
        console.error('[Lambda Executor] Raw payload was:', payloadString);
        debugTracer.error('[Lambda Executor] Error parsing response', 
          { functionName }, 
          { error: parseError, rawPayload: payloadString }
        );
        const errorResult = { error: `Failed to parse Lambda response: ${parseError}` };
        debugTracer.lambdaResponse(functionName, null, errorResult);
        debugTracer.endTimer(timerId);
        return errorResult;
      }
    }
    
    console.error('[Lambda Executor] ❌ No response payload from Lambda');
    debugTracer.error('[Lambda Executor] No response payload from Lambda', { functionName });
    const noPayloadError = { error: "No response payload from Lambda" };
    debugTracer.lambdaResponse(functionName, null, noPayloadError);
    debugTracer.endTimer(timerId);
    return noPayloadError;
  } catch (error) {
    console.error('\n========================================');
    console.error('[Lambda Executor] ❌ LAMBDA INVOCATION FAILED');
    console.error('[Lambda Executor] Error:', error);
    console.error('[Lambda Executor] Error type:', error instanceof Error ? error.constructor.name : typeof error);
    console.error('[Lambda Executor] Error message:', error instanceof Error ? error.message : String(error));
    console.error('[Lambda Executor] Stack trace:', error instanceof Error ? error.stack : 'No stack trace');
    console.error('========================================\n');
    
    debugTracer.error('[Lambda Executor] Lambda invocation failed', 
      { functionName: lambdaArn }, 
      { 
        error: error instanceof Error ? error.message : error,
        stack: error instanceof Error ? error.stack : undefined,
        code: (error as any).code,
        statusCode: (error as any).$metadata?.httpStatusCode
      }
    );
    
    // Log specific AWS SDK errors
    if (error instanceof Error) {
      if (error.name === 'CredentialsProviderError' || error.message.includes('Could not load credentials')) {
        console.error('[Lambda Executor] 🔑 AWS CREDENTIALS ERROR');
        console.error('[Lambda Executor] Please check:');
        console.error('[Lambda Executor] - AWS_ACCESS_KEY_ID is set correctly');
        console.error('[Lambda Executor] - AWS_SECRET_ACCESS_KEY is set correctly');
        console.error('[Lambda Executor] - AWS_SESSION_TOKEN is set (for temporary credentials)');
        debugTracer.error('[Lambda Executor] AWS credentials error - check AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, and AWS_SESSION_TOKEN', 
          { functionName: lambdaArn }
        );
      } else if (error.name === 'ResourceNotFoundException') {
        console.error('[Lambda Executor] 🔍 Lambda function not found');
        console.error('[Lambda Executor] Function name:', lambdaArn);
        debugTracer.error('[Lambda Executor] Lambda function not found - check the ARN', 
          { functionName: lambdaArn }
        );
      } else if (error.name === 'AccessDeniedException') {
        console.error('[Lambda Executor] 🚫 Access denied to Lambda function');
        console.error('[Lambda Executor] Check IAM permissions for lambda:InvokeFunction');
        debugTracer.error('[Lambda Executor] Access denied - check IAM permissions', 
          { functionName: lambdaArn }
        );
      } else if (error.name === 'ExpiredTokenException' || error.message.includes('security token')) {
        console.error('[Lambda Executor] ⏰ AWS SESSION TOKEN EXPIRED');
        console.error('[Lambda Executor] Your temporary credentials have expired');
        console.error('[Lambda Executor] Please refresh your AWS credentials');
        debugTracer.error('[Lambda Executor] AWS session token expired - refresh your credentials', 
          { functionName: lambdaArn }
        );
      }
    }
    
    const errorResult = { 
      error: `Lambda invocation failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
      details: error instanceof Error ? error.stack : undefined
    };
    debugTracer.lambdaResponse(lambdaArn, null, errorResult);
    debugTracer.endTimer(timerId);
    return errorResult;
  }
}

/**
 * Creates a tool executor function that invokes a Lambda
 * @param lambdaArn - The ARN of the Lambda function
 * @returns An async function that can be used as a tool executor
 */
export function createLambdaToolExecutor(lambdaArn: string) {
  return async (input: any) => {
    console.log('\n[Lambda Tool Executor] 🔧 Tool execution requested');
    console.log('[Lambda Tool Executor] Lambda ARN:', lambdaArn);
    console.log('[Lambda Tool Executor] Input:', JSON.stringify(input, null, 2));
    
    debugTracer.debug('[Lambda Tool Executor] Creating executor', 
      { functionName: lambdaArn }, 
      { input }
    );
    
    // Convert input object to parameters
    const parameters: Record<string, any> = {};
    
    // Handle different input formats
    if (typeof input === 'object' && input !== null) {
      Object.assign(parameters, input);
    }
    
    console.log('[Lambda Tool Executor] Parameters prepared:', JSON.stringify(parameters, null, 2));
    debugTracer.trace('[Lambda Tool Executor] Prepared parameters', 
      { functionName: lambdaArn }, 
      parameters
    );
    
    debugTracer.lambdaInvoke(lambdaArn, parameters);
    const result = await invokeLambda(lambdaArn, parameters);
    
    console.log('[Lambda Tool Executor] ✅ Tool execution completed');
    console.log('[Lambda Tool Executor] Result:', JSON.stringify(result, null, 2));
    
    debugTracer.debug('[Lambda Tool Executor] Execution completed', 
      { functionName: lambdaArn }, 
      { result }
    );
    
    return result;
  };
} 