# Nexus Integration Troubleshooting Guide

## Common Issues and Solutions

### 1. "The server had an error while processing your request" Error

This error typically occurs when the OpenAI Realtime API fails to process a response due to tool execution failures.

#### Symptoms
- Error appears in debug logs as `response.done` with `status: "failed"`
- Usually happens when trying to use tools like weather lookup, currency conversion, etc.

#### Root Causes
1. **Missing AWS Credentials**: Lambda functions cannot be invoked without proper AWS credentials
2. **Invalid Lambda ARNs**: The Lambda function specified in the CSV doesn't exist
3. **Insufficient IAM Permissions**: AWS credentials lack permission to invoke Lambda functions
4. **Lambda Function Errors**: The Lambda function itself is throwing errors

#### Solutions

##### 1. Check AWS Credentials
Ensure your `.env.local` file contains valid AWS credentials:
```bash
AWS_ACCESS_KEY_ID=your_access_key_here
AWS_SECRET_ACCESS_KEY=your_secret_key_here
AWS_REGION=us-east-1

# For temporary credentials (e.g., from AWS SSO or STS)
AWS_SESSION_TOKEN=your_session_token_here
```

You should see this in your terminal logs when starting the server:
```
[API Session] Configuration Status:
[API Session] - AWS Access Key ID exists: true
[API Session] - AWS Secret Key exists: true
[API Session] - AWS Session Token exists: true
[API Session] ✅ Using temporary AWS credentials (with session token)
```

##### 2. Verify Lambda Functions Exist
Check that the Lambda functions specified in your `agent_tools.csv` actually exist in your AWS account:
```bash
aws lambda list-functions --region us-east-1 | grep "get_weather"
```

##### 3. Test Lambda Permissions
Test if your credentials can invoke Lambda functions:
```bash
aws lambda invoke \
  --function-name get_weather-104 \
  --payload '{"parameters":[{"name":"city","type":"string","value":"New York"}]}' \
  response.json
```

##### 4. Enable Debug Logging
Run the application with debug logging enabled:
```bash
DEBUG_AGENTS=true npm run dev
```

This will show detailed traces of:
- Tool registration
- Lambda invocation attempts
- Error details with stack traces

### 2. Agent Not Responding (Silent Failure)

#### Symptoms
- User sends a message but agent doesn't respond
- No error messages appear
- Agent seems to be "stuck" or "paused"
- No Lambda invocation logs appear in console

#### Root Causes
1. **Missing AWS Session Token**: When using temporary AWS credentials, the session token is required
2. **Tool execution failing silently**: The tool fails but doesn't properly propagate the error
3. **Agent waiting for tool response**: The agent is stuck waiting for a Lambda response that never comes

#### Solutions

##### 1. Check Console Logs
With the enhanced logging, you should see:
```
==========================================
[Debug Tracer] 🛠️  TOOL INVOCATION: get_weather-104
[Debug Tracer] Agent: utility_master
[Debug Tracer] Arguments: [{"city": "New York"}]
==========================================

[Lambda Tool Executor] 🔧 Tool execution requested
[Lambda Tool Executor] Lambda ARN: arn:aws:lambda:us-east-1:123456:function:get_weather-104

========================================
[Lambda Executor] 🚀 LAMBDA INVOCATION STARTING
[Lambda Executor] ARN: arn:aws:lambda:us-east-1:123456:function:get_weather-104
[Lambda Executor] Parameters: {"city": "New York"}
========================================
```

If you don't see these logs, the tool is not being invoked at all.

##### 2. Verify Temporary Credentials
For temporary AWS credentials (e.g., from AWS SSO), ensure all three values are set:
```bash
# In your .env.local file
AWS_ACCESS_KEY_ID=ASIAXXXXXXXXXXX
AWS_SECRET_ACCESS_KEY=XXXXXXXXXXXXXXXXXXXXXXXXX
AWS_SESSION_TOKEN=IQoJb3JpZ2luX2VjEJ....(very long token)
```

##### 3. Check for Expired Credentials
If you see this error:
```
[Lambda Executor] ⏰ AWS SESSION TOKEN EXPIRED
[Lambda Executor] Your temporary credentials have expired
```

You need to refresh your AWS credentials and restart the application.

### 3. Tools Not Appearing for Agents

#### Symptoms
- Debug logs show "0 tools created for agent"
- Agent cannot perform expected actions

#### Solutions
1. Verify the `agent_uuid` in `agent_tools.csv` matches the UUID from the Nexus API
2. Check that the skills JSON in the CSV is properly formatted
3. Ensure tool names in the CSV match the expected format

### 4. Graceful Degradation

With the fixes implemented, the system now handles tool failures gracefully:
- Failed tool calls return user-friendly error messages instead of crashing
- The supervisor agent provides alternative suggestions when tools are unavailable
- Users are informed politely when features are temporarily unavailable

Example responses when tools fail:
- "I apologize, but I'm having trouble accessing weather information right now."
- "The weather lookup feature is temporarily unavailable. Is there something else I can help you with?"

## Lambda Invocation Logs

When everything is working correctly, you should see logs like this:

```
[Lambda Executor] 🚀 LAMBDA INVOCATION STARTING
[Lambda Executor] ARN: arn:aws:lambda:us-east-1:739649339569:function:get_weather-104
[Lambda Executor] Parameters: {
  "city": "New York"
}

[Lambda Executor] ✅ Lambda invocation completed
[Lambda Executor] Duration: 523 ms
[Lambda Executor] Status Code: 200

[Lambda Executor] 🎯 FINAL RESULT:
{
  "weather": "Sunny, 72°F",
  "city": "New York"
}

[Debug Tracer] ✅ TOOL COMPLETED: get_weather-104
```

## Debug Checklist

When encountering issues:

1. **Check Terminal Logs**
   - Look for AWS credential warnings
   - Check for Lambda invocation errors
   - Review tool registration logs
   - Look for the tool invocation logs (🛠️ TOOL INVOCATION)
   - Check for Lambda execution logs (🚀 LAMBDA INVOCATION STARTING)

2. **Enable Debug Mode**
   ```bash
   DEBUG_AGENTS=true npm run dev
   ```

3. **Verify Configuration**
   - AWS credentials are set (including AWS_SESSION_TOKEN if using temporary credentials)
   - CSV files are properly formatted
   - Agent UUIDs match between API and CSV

4. **Test Individual Components**
   - Test Lambda functions directly with AWS CLI
   - Verify Nexus API access with curl
   - Check agent handoffs in simple scenarios

## Prevention

To prevent these issues:

1. **Set Up AWS Credentials Early**
   - Configure all required credentials before loading Nexus agents
   - For temporary credentials, include AWS_SESSION_TOKEN
   - Use IAM roles with minimal required permissions

2. **Validate CSV Files**
   - Ensure proper JSON escaping in CSV cells
   - Verify UUIDs match between files
   - Test with a simple agent first

3. **Monitor Logs**
   - Keep terminal logs visible during development
   - Watch for warning messages about missing configurations
   - Use debug mode when adding new agents or tools
   - Look for the new detailed Lambda invocation logs 