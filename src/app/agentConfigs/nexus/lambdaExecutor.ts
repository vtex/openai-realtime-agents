import { LambdaClient, InvokeCommand } from "@aws-sdk/client-lambda";

// Initialize Lambda client
const lambdaClient = new LambdaClient({ 
  region: "us-east-1",
  // AWS credentials will be picked up from environment variables or AWS config
});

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
  try {
    // Extract function name from ARN
    const functionName = lambdaArn.split(':').pop() || lambdaArn;
    
    // Prepare payload in the expected format
    const payload = {
      parameters: Object.entries(parameters).map(([name, value]) => ({
        name,
        type: typeof value,
        value
      }))
    };

    const command = new InvokeCommand({
      FunctionName: functionName,
      InvocationType: "RequestResponse",
      Payload: Buffer.from(JSON.stringify(payload))
    });

    const response = await lambdaClient.send(command);
    
    if (response.Payload) {
      const result = JSON.parse(new TextDecoder().decode(response.Payload));
      
      // Parse the response structure based on the example
      if (result.response?.functionResponse?.responseBody?.TEXT?.body) {
        return JSON.parse(result.response.functionResponse.responseBody.TEXT.body);
      }
      
      // Fallback to direct result if structure is different
      return result;
    }
    
    return { error: "No response payload from Lambda" };
  } catch (error) {
    console.error("Lambda invocation error:", error);
    return { error: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * Creates a tool executor function that invokes a Lambda
 * @param lambdaArn - The ARN of the Lambda function
 * @returns An async function that can be used as a tool executor
 */
export function createLambdaToolExecutor(lambdaArn: string) {
  return async (input: any) => {
    // Convert input object to parameters
    const parameters: Record<string, any> = {};
    
    // Handle different input formats
    if (typeof input === 'object' && input !== null) {
      Object.assign(parameters, input);
    }
    
    return invokeLambda(lambdaArn, parameters);
  };
} 