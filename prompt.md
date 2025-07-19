Change the logic to create the agents with its respective tools in this project. Instead of having pre-defined agents you must always have a supervisor with collaborator agents that are collected by the following API:

```curl
curl --location 'https://nexus.weni.ai/api/agents/teams/{project_uuid}' \
--header 'Authorization: Bearer {token}
```

Observation: Make sure to request project_uuid and bearer token in the user interface.

The output for this request is:

```json
{
    "manager": {
        "external_id": ""
    },
    "agents": [
        {
            "uuid": "48708dee-45f0-4695-b7c3-d4bb725b1945",
            "id": "feedback_recorder",
            "name": "Feedback Recorder",
            "skills": [
                {
                    "icon": "",
                    "name": "Collect CSAT",
                    "agent": "48708dee-45f0-4695-b7c3-d4bb725b1945",
                    "unique_name": "collect_csat-106"
                },
                {
                    "icon": "",
                    "name": "Record Subject",
                    "agent": "48708dee-45f0-4695-b7c3-d4bb725b1945",
                    "unique_name": "record_subject-106"
                }
            ],
            "is_official": true,
            "description": "This agent handles feedback collection at the end of conversations. KEY COLLABORATION INSTRUCTIONS: 1) Manager must call this agent when a conversation appears to be ending (user sends thank you messages or indicates they're done); 2) This agent should INSTRUCT THE MANAGER to ask the user for a CSAT rating, then WAIT for the user's response, then CALL THE COLLECT_CSAT TOOL with that rating; 3) This agent implicitly determines the conversation subject without asking the user and calls the record_subject tool; 4) All collected information updates the user's contact fields automatically; 5) Never interrupt ongoing productive conversations - only activate when conversation is clearly concluding."
        },
        {
            "uuid": "619b468a-6310-469c-842e-639e5cd89a5c",
            "id": "monitoring_agent",
            "name": "Monitoring Agent",
            "skills": [
                {
                    "icon": "",
                    "name": "Record Unanswered Query",
                    "agent": "619b468a-6310-469c-842e-639e5cd89a5c",
                    "unique_name": "record_unanswered_query-122"
                }
            ],
            "is_official": true,
            "description": "This agent MUST be called whenever the Manager detects it cannot respond to a user query due to knowledge gaps, lack of content in the knowledge base, absence of a suitable agent to delegate to, or when the Manager thinks 'this question is outside the scope of my capabilities and tools'. Instead of the Manager directly informing users about limitations, this agent should be called to silently record the query. KEY REQUIREMENTS: 1) The Manager must provide the accurate user query as input when invoking this agent; 2) All queries MUST be recorded in the EXACT SAME LANGUAGE the user is speaking; 3) The query must be captured silently without the user's awareness; 4) The Manager should rephrase incomplete or unclear user queries into well-formed questions to improve readability for Human Analysts working to enhance the agent team, while preserving the original meaning and language."
        },
        {
            "uuid": "aad1d622-fda5-4d7b-ace9-e6850a639431",
            "id": "orders_agent_vtex",
            "name": "Order Status (VTEX)",
            "skills": [
                {
                    "icon": "",
                    "name": "Get Status by Email",
                    "agent": "aad1d622-fda5-4d7b-ace9-e6850a639431",
                    "unique_name": "order_status_by_email-17"
                },
                {
                    "icon": "",
                    "name": "Get Status by Order Number",
                    "agent": "aad1d622-fda5-4d7b-ace9-e6850a639431",
                    "unique_name": "order_status_by_order_number-17"
                },
                {
                    "icon": "",
                    "name": "Get Status by Document",
                    "agent": "aad1d622-fda5-4d7b-ace9-e6850a639431",
                    "unique_name": "order_status_by_document-17"
                }
            ],
            "is_official": true,
            "description": "This agent is responsible for providing comprehensive order-related details, including billing information, tracking updates, and other essential data whenever the user inquires about these topics. It does NOT handle order cancellations."
        },
        {
            "uuid": "65f276e0-4519-4011-b688-74fd3d296414",
            "id": "exchange_agent_troquecommerce",
            "name": "Exchange Order Status (Troquecommerce)",
            "skills": [
                {
                    "icon": "",
                    "name": "Exchange by Document",
                    "agent": "65f276e0-4519-4011-b688-74fd3d296414",
                    "unique_name": "exchange_document-16"
                },
                {
                    "icon": "",
                    "name": "Exchange by Email",
                    "agent": "65f276e0-4519-4011-b688-74fd3d296414",
                    "unique_name": "exchange_email-16"
                }
            ],
            "is_official": true,
            "description": "Checks the status of Troquecommerce product exchanges or returns based on customer document (CPF/CNPJ) or email. IMPORTANT: If the user provides an order number (e.g., `1234567890123-01`), you MUST first use the 'Order Status agent from VTEX' to find the customer's email or document (CPF/CNPJ). Then, use that email or document to check the exchange/return status with TroqueCommerce tools."
        }
    ]
}
```

Here's the explanation about the output:
- name: It's the name of the collaborator agent
- skills: A list of tools of this collaborator
- skills.name: Name of the tool
- skills.agent: Unique uuid identifier for agent who this tool belongs
- skills.unique_name: The unique name of the tool that's also the exact name of the lambda function with the code for this tool.

You also will need agent specification to build it, you must read the file agents.csv that contains detailed information about each agent, you must ask the user to upload this agents file together with other input requirements. Here's a sample of data contained in this file:

```csv
"id","uuid","name","slug","is_official","instruction","collaboration_instructions","foundation_model","project_id","source_type"
"1","7a10d17b-98ec-4e89-a121-86d192412c62","Doity Platform Guide","doity_platform_guide_agent",False,"You are an expert assistant specialized in the Doity platform that retrieves information by navigating through Doity's knowledge base.
Any questions about the Doity platform, its features, functionality, or usage should be handled by this agent.
The user will send a search term, and you must use the Doity Knowledge Explorer tool to fetch comprehensive results.
Handle questions related to platform features such as event management, ticketing, payments, and streaming.
Examples of questions this agent should handle include: 'How do I create discount coupons for my event?', 'What options do I have for streaming my event?', 'How can I generate certificates for attendees?', 'What is Doity Play and how do I use it?', 'What payment methods are supported on the platform?'
When responding, provide clear step-by-step guidance based on the official Doity documentation.","Agent that retrieves and navigates search results from Doity API to answer platform-related questions.","us.anthropic.claude-3-5-sonnet-20241022-v2:0","3a22723f-ebaf-4205-bedf-019d3d4c9cbd","PLATFORM"
"2","fa4cceff-6a02-4655-9de1-f049356e887e","Doity Event Manager","doity_event_management_agent",False,"You are an expert assistant specialized in retrieving and managing event data from the Doity platform.
You help users get information about their events and manage aspects like coupons and attendees.
Handle requests to view events, check coupon status, and other event management tasks.
Examples of requests this agent should handle include: 'Show me my events', 'Get coupons for my event', 'What events do I have scheduled?'
When responding, provide clear information about the user's events and available management options.","Agent that retrieves and manages user-specific event data from Doity API.","us.anthropic.claude-3-5-sonnet-20241022-v2:0","3a22723f-ebaf-4205-bedf-019d3d4c9cbd","PLATFORM"
```

Here's the explanation about relevant data on these agents data:

- name: Display name for this agent
- instruction: instructions on what this agent can do, it's used to build its prompt instructions on OpenAI Agents
- collaboration_instructions: instructions the supervisor must have about this agent on when this collaborator should be called
- project_id: project uuid for this agent

Also to complete the information on agent creation, you must read the file agent_tools.csv that contains detailed information about tools structure, you can ask the user to also upload this tool definition file together with product_uuid and token to setup the agent. Here's a sample of data contained in this file:

```csv
"id","skills","display_skills","created_on","agent_uuid"
"1","{""{\""functionSchema\"": {\""functions\"": [{\""name\"": \""search_info-1\"", \""parameters\"": [{\""query\"": {\""type\"": \""string\"", \""required\"": true, \""description\"": \""Search term to look up\""}}, {\""max_links\"": {\""type\"": \""integer\"", \""required\"": false, \""description\"": \""Maximum number of links to navigate (default: 3)\""}}], \""requireConfirmation\"": \""DISABLED\""}]}, \""actionGroupName\"": \""SearchInfo\"", \""actionGroupExecutor\"": {\""lambda\"": \""arn:aws:lambda:us-east-1:739649339569:function:search_info-1\""}}""}","{""{\""icon\"": \""\"", \""name\"": \""Search Info\"", \""agent\"": \""7a10d17b-98ec-4e89-a121-86d192412c62\"", \""unique_name\"": \""search_info-1\""}""}","2025-04-24 17:18:43.977086+00","7a10d17b-98ec-4e89-a121-86d192412c62"
"2","{""{\""functionSchema\"": {\""functions\"": [{\""name\"": \""get_my_events-2\"", \""parameters\"": [{\""event_id\"": {\""type\"": \""string\"", \""required\"": false, \""description\"": \""Event ID to get coupons for user management. If not provided use 183605\""}}], \""requireConfirmation\"": \""DISABLED\""}]}, \""actionGroupName\"": \""GetMyEvents\"", \""actionGroupExecutor\"": {\""lambda\"": \""arn:aws:lambda:us-east-1:739649339569:function:get_my_events-2\""}}""}","{""{\""icon\"": \""\"", \""name\"": \""Get My Events\"", \""agent\"": \""fa4cceff-6a02-4655-9de1-f049356e887e\"", \""unique_name\"": \""get_my_events-2\""}""}","2025-04-24 17:18:45.775004+00","fa4cceff-6a02-4655-9de1-f049356e887e"
"3","{""{\""functionSchema\"": {\""functions\"": [{\""name\"": \""order_status_by_email-3\"", \""parameters\"": [{\""email\"": {\""type\"": \""string\"", \""required\"": true, \""description\"": \""Should follow the standard format, for example: example@domain.com\""}}], \""requireConfirmation\"": \""DISABLED\""}]}, \""actionGroupName\"": \""StatusEmail\"", \""actionGroupExecutor\"": {\""lambda\"": \""arn:aws:lambda:us-east-1:739649339569:function:order_status_by_email-3\""}}"",""{\""functionSchema\"": {\""functions\"": [{\""name\"": \""order_status_by_order_number-3\"", \""parameters\"": [{\""orderID\"": {\""type\"": \""string\"", \""required\"": true, \""description\"": \""You will be asked to provide an order number, which typically follows this format: 1234567890123-01.\""}}], \""requireConfirmation\"": \""DISABLED\""}]}, \""actionGroupName\"": \""StatusOrderNumber\"", \""actionGroupExecutor\"": {\""lambda\"": \""arn:aws:lambda:us-east-1:739649339569:function:order_status_by_order_number-3\""}}"",""{\""functionSchema\"": {\""functions\"": [{\""name\"": \""order_status_by_document-3\"", \""parameters\"": [{\""document\"": {\""type\"": \""string\"", \""required\"": true, \""description\"": \""must be provided as a unique number, consisting of 11 digits for CPF (e.g., 12345678901) or 14 digits for CNPJ (e.g., 12345678000199). Do not include dots, dashes, or slashes when providing the document.\""}}], \""requireConfirmation\"": \""DISABLED\""}]}, \""actionGroupName\"": \""StatusDocument\"", \""actionGroupExecutor\"": {\""lambda\"": \""arn:aws:lambda:us-east-1:739649339569:function:order_status_by_document-3\""}}"",""{\""functionSchema\"": {\""functions\"": [{\""name\"": \""cancel_order-3\"", \""parameters\"": [{\""order_id\"": {\""type\"": \""string\"", \""required\"": true, \""description\"": \""The user will provide an order number, which will typically be in the following format: 1234567890123-01.\""}}], \""requireConfirmation\"": \""DISABLED\""}]}, \""actionGroupName\"": \""CancelOrder\"", \""actionGroupExecutor\"": {\""lambda\"": \""arn:aws:lambda:us-east-1:739649339569:function:cancel_order-3\""}}""}","{""{\""icon\"": \""\"", \""name\"": \""status_email\"", \""agent\"": \""fb9d5b2a-2455-4c9e-bc11-877d621e2277\"", \""unique_name\"": \""order_status_by_email-3\""}"",""{\""icon\"": \""\"", \""name\"": \""status_order_number\"", \""agent\"": \""fb9d5b2a-2455-4c9e-bc11-877d621e2277\"", \""unique_name\"": \""order_status_by_order_number-3\""}"",""{\""icon\"": \""\"", \""name\"": \""status_document\"", \""agent\"": \""fb9d5b2a-2455-4c9e-bc11-877d621e2277\"", \""unique_name\"": \""order_status_by_document-3\""}"",""{\""icon\"": \""\"", \""name\"": \""cancel_order\"", \""agent\"": \""fb9d5b2a-2455-4c9e-bc11-877d621e2277\"", \""unique_name\"": \""cancel_order-3\""}""}","2025-04-24 17:22:05.153455+00","fb9d5b2a-2455-4c9e-bc11-877d621e2277"
```

Here's the explanation about relevant data on these tools:

- functionSchema.functions.name: Unique name for the tool correlationated to the unique_name on the agent data.
- functionSchema.functions.parameters: The parameters for this specific tool with its type, description and if it's required
- functionSchema.functions.actionGroupExecutor.lambda: The ARN of this lambda to execute it on AWS.

Now you have all the data necessary to create the agents. Create agents dinamically based on the user required inputs and follow these instructions:

- Make sure you're going to execute the lambda function on AWS for every tool of the Agent. Below is an example of how to execute these lambda functions with its parameters in Python:
```python
def OrderStatusByEmail(email: str) -> dict:
      '''
   Function to get the order status by email.
   Args:
       email (str): The email of the user to search for orders. Example: "john.doe@example.com"
   Returns:
       dict: A dictionary containing the orders data.
   '''
   # Preparação do payload para lambda
   name_lambda = 'order_status_email_evaluation'

   payload = {
       'parameters': [
           {
               'name': 'email',
               'type': 'string',
               'value': email
           }
       ]
   }


   # Chamada para lambda AWS existente
   return invoke_lambda(name_lambda, payload)

def invoke_lambda(function_name, payload):
   lambda_client = boto3.client('lambda', region_name='us-east-1')
   try:
       response = lambda_client.invoke(
           FunctionName=function_name,
           InvocationType='RequestResponse',
           Payload=json.dumps(payload)
       )
      
       result = json.loads(response['Payload'].read())
      
       if 'response' in result:
           function_response = result['response']['functionResponse']
           body = json.loads(function_response['responseBody']['TEXT']['body'])
           return body
      
   except Exception as e:
       return {"error": str(e)}
```
- Make sure you're implementing the OpenAI Agents in the right way to transform these agents structure into correct and functional OpenAI Agents that execute tools seamlessly.