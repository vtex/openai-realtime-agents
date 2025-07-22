# Nexus Integration Setup Guide

This guide explains how to set up the Nexus integration for dynamic agent creation with AWS Lambda tools.

## Prerequisites

1. **Nexus Account**: You need access to a Nexus project with:
   - Project UUID
   - Bearer token for API access
   - `agents.csv` file with agent definitions
   - `agent_tools.csv` file with tool definitions

2. **AWS Account**: You need AWS credentials with permissions to invoke Lambda functions

## Setup Steps

### 1. Environment Variables

Create a `.env` file in the project root (copy from `.env.sample` if available) and add:

```bash
# OpenAI Configuration
OPENAI_API_KEY=your_openai_api_key_here

# AWS Configuration for Lambda Functions
AWS_ACCESS_KEY_ID=your_aws_access_key_id
AWS_SECRET_ACCESS_KEY=your_aws_secret_access_key
AWS_REGION=us-east-1  # or your preferred region
```

### 2. AWS Credentials

You have several options for providing AWS credentials:

#### Option A: Environment Variables (Recommended for Development)
Set the credentials in your `.env` file as shown above.

#### Option B: AWS Profile
If you have AWS CLI configured, you can use a profile:
```bash
# In .env file
AWS_PROFILE=your_profile_name
```

#### Option C: IAM Role (For Production)
If running on EC2 or ECS, use IAM roles attached to the instance/container.

### 3. Required AWS Permissions

Your AWS credentials need the following IAM policy permissions:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "lambda:InvokeFunction"
      ],
      "Resource": "arn:aws:lambda:*:*:function:*"
    }
  ]
}
```

Note: You can restrict the Resource to specific Lambda functions for better security.

### 4. Using the Nexus Integration

1. Start the application:
   ```bash
   npm run dev
   ```

2. Navigate to http://localhost:3000

3. Select "nexus" from the Scenario dropdown

4. Enter your configuration:
   - **Project UUID**: Your Nexus project identifier
   - **Bearer Token**: Your Nexus API authentication token
   - **Agents CSV**: Upload the `agents.csv` file
   - **Tools CSV**: Upload the `agent_tools.csv` file

5. Click "Load Nexus Agents"

The system will:
- Fetch agent data from the Nexus API
- Parse the CSV files for detailed configurations
- Create dynamic agents with Lambda-based tools
- Set up a supervisor agent to coordinate all collaborators

## Troubleshooting

### AWS Credentials Error
If you see "AWS credentials not configured", ensure:
- Your `.env` file contains valid AWS credentials
- The credentials have permission to invoke Lambda functions
- The Lambda function names/ARNs in your CSV are correct

### Lambda Invocation Errors
Check:
- Lambda function exists in the specified region
- Function name is correctly extracted from ARN
- Your AWS credentials have invoke permissions
- The Lambda function accepts the expected payload format

### CSV Parsing Issues
Ensure:
- CSV files are properly formatted with correct headers
- JSON data within CSV cells is properly escaped
- File encoding is UTF-8

## Lambda Function Payload Format

The Lambda functions should expect a payload in this format:
```json
{
  "parameters": [
    {
      "name": "parameterName",
      "type": "string",
      "value": "parameterValue"
    }
  ]
}
```

And return responses in this format:
```json
{
  "response": {
    "functionResponse": {
      "responseBody": {
        "TEXT": {
          "body": "{\"result\": \"your response data\"}"
        }
      }
    }
  }
}
``` 