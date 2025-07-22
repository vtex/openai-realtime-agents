import { NextResponse } from 'next/server';

export async function GET() {
  // Log configuration status
  console.log('[API Session] Configuration Status:');
  console.log('[API Session] - OpenAI API Key exists:', !!process.env.OPENAI_API_KEY);
  console.log('[API Session] - AWS Access Key ID exists:', !!process.env.AWS_ACCESS_KEY_ID);
  console.log('[API Session] - AWS Secret Key exists:', !!process.env.AWS_SECRET_ACCESS_KEY);
  console.log('[API Session] - AWS Session Token exists:', !!process.env.AWS_SESSION_TOKEN);
  console.log('[API Session] - AWS Region:', process.env.AWS_REGION || 'us-east-1');
  
  // Warn about missing AWS credentials for Nexus agents
  if (!process.env.AWS_ACCESS_KEY_ID || !process.env.AWS_SECRET_ACCESS_KEY) {
    console.warn('[API Session] ⚠️  AWS credentials not configured!');
    console.warn('[API Session] ⚠️  Nexus agent tools (Lambda functions) will fail without AWS credentials.');
    console.warn('[API Session] ⚠️  Please set AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY in your .env.local file');
    if (!process.env.AWS_SESSION_TOKEN) {
      console.warn('[API Session] ⚠️  If using temporary credentials, also set AWS_SESSION_TOKEN');
    }
  } else {
    console.log('[API Session] ✅ AWS credentials configured');
    if (process.env.AWS_SESSION_TOKEN) {
      console.log('[API Session] ✅ Using temporary AWS credentials (with session token)');
    } else {
      console.log('[API Session] ✅ Using permanent AWS credentials');
    }
  }
  
  const apiKey = process.env.OPENAI_API_KEY;

  if (!apiKey) {
    return NextResponse.json(
      { error: 'OpenAI API key not configured' },
      { status: 500 }
    );
  }

  try {
    const response = await fetch('https://api.openai.com/v1/realtime/sessions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: 'gpt-4o-realtime-preview-2025-06-03',
        voice: 'sage'
      })
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error('[API Session] OpenAI API error:', response.status, errorText);
      throw new Error(`OpenAI API error: ${response.statusText}`);
    }

    const data = await response.json();
    return NextResponse.json(data);
  } catch (error) {
    console.error('[API Session] Error creating realtime session:', error);
    return NextResponse.json(
      { error: 'Failed to create realtime session' },
      { status: 500 }
    );
  }
}
