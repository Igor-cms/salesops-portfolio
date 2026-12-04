import "https://deno.land/x/xhr@0.1.0/mod.ts";
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const GOOGLE_CLIENT_ID = Deno.env.get('GOOGLE_CLIENT_ID');
const GOOGLE_CLIENT_SECRET = Deno.env.get('GOOGLE_CLIENT_SECRET');
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

const SCOPES = [
  'https://www.googleapis.com/auth/calendar.readonly',
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/userinfo.email',
  // Leitura das gravações/transcrições do Meet no Drive (Fase 2 — Resumos de Reunião)
  'https://www.googleapis.com/auth/drive.readonly'
].join(' ');

serve(async (req) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  const url = new URL(req.url);
  const pathParts = url.pathname.split('/');
  const action = pathParts[pathParts.length - 1];

  console.log('OAuth action:', action);

  // Handle OAuth callback (GET request from Google redirect)
  if (action === 'callback' && req.method === 'GET') {
    const code = url.searchParams.get('code');
    const state = url.searchParams.get('state');
    const error = url.searchParams.get('error');

    console.log('OAuth callback received, code:', code ? 'present' : 'missing', 'state:', state);

    if (error) {
      console.error('OAuth error from Google:', error);
      const redirectUrl = state ? `${JSON.parse(atob(state)).redirect_url}?error=${encodeURIComponent(error)}` : '/settings?error=oauth_failed';
      return new Response(null, {
        status: 302,
        headers: { Location: redirectUrl }
      });
    }

    if (!code || !state) {
      console.error('Missing code or state in callback');
      return new Response(null, {
        status: 302,
        headers: { Location: '/settings?error=missing_params' }
      });
    }

    try {
      // Parse state to get connection type and IDs
      const stateData = JSON.parse(atob(state));
      const { user_id, client_id, redirect_url, type } = stateData;

      console.log('Processing callback, type:', type, 'user_id:', user_id, 'client_id:', client_id);

      // Exchange code for tokens
      const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code,
          client_id: GOOGLE_CLIENT_ID!,
          client_secret: GOOGLE_CLIENT_SECRET!,
          redirect_uri: `${SUPABASE_URL}/functions/v1/google-calendar-oauth/callback`,
          grant_type: 'authorization_code'
        })
      });

      const tokenData = await tokenResponse.json();
      console.log('Token exchange response status:', tokenResponse.status);

      if (!tokenResponse.ok) {
        console.error('Token exchange failed:', tokenData);
        return new Response(null, {
          status: 302,
          headers: { Location: `${redirect_url}?error=token_exchange_failed` }
        });
      }

      const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
      const expiresAt = new Date(Date.now() + tokenData.expires_in * 1000).toISOString();

      // Handle client calendar connection
      if (type === 'client_calendar' && client_id) {
        // Get user's email from Google
        const userInfoResponse = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
          headers: { Authorization: `Bearer ${tokenData.access_token}` }
        });
        const userInfo = await userInfoResponse.json();
        const calendarEmail = userInfo.email;

        console.log('Client calendar email:', calendarEmail);

        // Update client with calendar tokens
        const { error: dbError } = await supabase
          .from('clients')
          .update({
            google_calendar_access_token: tokenData.access_token,
            google_calendar_refresh_token: tokenData.refresh_token,
            google_calendar_expires_at: expiresAt,
            google_calendar_email: calendarEmail,
            updated_at: new Date().toISOString()
          })
          .eq('id', client_id);

        if (dbError) {
          console.error('Database error storing client calendar tokens:', dbError);
          return new Response(null, {
            status: 302,
            headers: { Location: `${redirect_url}?error=db_error` }
          });
        }

        console.log('Client calendar tokens stored successfully for client:', client_id);
        return new Response(null, {
          status: 302,
          headers: { Location: `${redirect_url}?success=client_calendar_connected` }
        });
      }

      // Handle user calendar connection (existing flow)
      if (user_id) {
        // Get user's calendar info
        const calendarResponse = await fetch('https://www.googleapis.com/calendar/v3/calendars/primary', {
          headers: { Authorization: `Bearer ${tokenData.access_token}` }
        });
        const calendarData = await calendarResponse.json();
        const calendarId = calendarData.id || 'primary';

        // Fetch the Google account email so invites are routed to the
        // address actually connected to the calendar (not the signup email).
        const userInfoResponse = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
          headers: { Authorization: `Bearer ${tokenData.access_token}` }
        });
        const userInfo = await userInfoResponse.json();
        const calendarEmail = userInfo.email ?? null;

        console.log('Calendar ID:', calendarId, 'Calendar Email:', calendarEmail);

        // Upsert the token (insert or update if exists)
        const { error: dbError } = await supabase
          .from('google_calendar_tokens')
          .upsert({
            user_id,
            access_token: tokenData.access_token,
            refresh_token: tokenData.refresh_token,
            token_expires_at: expiresAt,
            calendar_id: calendarId,
            calendar_email: calendarEmail,
            scopes: SCOPES,
            updated_at: new Date().toISOString()
          }, { onConflict: 'user_id' });

        if (dbError) {
          console.error('Database error storing tokens:', dbError);
          return new Response(null, {
            status: 302,
            headers: { Location: `${redirect_url}?error=db_error` }
          });
        }

        console.log('Tokens stored successfully for user:', user_id);
        return new Response(null, {
          status: 302,
          headers: { Location: `${redirect_url}?success=calendar_connected` }
        });
      }

      throw new Error('Invalid callback state - missing user_id or client_id');

    } catch (err) {
      console.error('Callback processing error:', err);
      return new Response(null, {
        status: 302,
        headers: { Location: '/settings?error=callback_failed' }
      });
    }
  }

  // Handle JSON API requests
  try {
    const body = await req.json();
    const { action: jsonAction, user_id, redirect_url } = body;

    console.log('JSON API action:', jsonAction, 'user_id:', user_id);

    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

    switch (jsonAction) {
      case 'initiate_auth': {
        if (!user_id || !redirect_url) {
          throw new Error('Missing user_id or redirect_url');
        }

        // Encode state with user info
        const state = btoa(JSON.stringify({ user_id, redirect_url, type: 'user_calendar' }));

        const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
        authUrl.searchParams.set('client_id', GOOGLE_CLIENT_ID!);
        authUrl.searchParams.set('redirect_uri', `${SUPABASE_URL}/functions/v1/google-calendar-oauth/callback`);
        authUrl.searchParams.set('response_type', 'code');
        authUrl.searchParams.set('scope', SCOPES);
        authUrl.searchParams.set('access_type', 'offline');
        authUrl.searchParams.set('prompt', 'consent');
        authUrl.searchParams.set('state', state);

        console.log('Generated auth URL for user:', user_id);

        return new Response(JSON.stringify({ auth_url: authUrl.toString() }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }

      case 'initiate_client_auth': {
        const { client_id: clientId } = body;
        if (!clientId || !redirect_url) {
          throw new Error('Missing client_id or redirect_url');
        }

        // Encode state with client info
        const state = btoa(JSON.stringify({ client_id: clientId, redirect_url, type: 'client_calendar' }));

        const clientScopes = [
          'https://www.googleapis.com/auth/calendar.readonly',
          'https://www.googleapis.com/auth/calendar.events',
          'https://www.googleapis.com/auth/userinfo.email',
          // Leitura das gravações/transcrições do Meet no Drive (Fase 2 — Resumos de Reunião)
          'https://www.googleapis.com/auth/drive.readonly'
        ].join(' ');

        const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
        authUrl.searchParams.set('client_id', GOOGLE_CLIENT_ID!);
        authUrl.searchParams.set('redirect_uri', `${SUPABASE_URL}/functions/v1/google-calendar-oauth/callback`);
        authUrl.searchParams.set('response_type', 'code');
        authUrl.searchParams.set('scope', clientScopes);
        authUrl.searchParams.set('access_type', 'offline');
        authUrl.searchParams.set('prompt', 'consent');
        authUrl.searchParams.set('state', state);

        console.log('Generated auth URL for client:', clientId);

        return new Response(JSON.stringify({ auth_url: authUrl.toString() }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }

      case 'get_status': {
        if (!user_id) {
          throw new Error('Missing user_id');
        }

        const { data, error } = await supabase
          .from('google_calendar_tokens')
          .select('calendar_id, token_expires_at, updated_at, calendar_email')
          .eq('user_id', user_id)
          .maybeSingle();

        if (error) {
          console.error('Error fetching token status:', error);
          throw error;
        }

        const isConnected = !!data;
        const isExpired = data ? new Date(data.token_expires_at) < new Date() : false;

        return new Response(JSON.stringify({
          is_connected: isConnected,
          calendar_id: data?.calendar_id,
          is_expired: isExpired,
          last_updated: data?.updated_at,
          calendar_email: data?.calendar_email || null
        }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }

      case 'disconnect': {
        if (!user_id) {
          throw new Error('Missing user_id');
        }

        // First get the token to revoke it with Google
        const { data: tokenData } = await supabase
          .from('google_calendar_tokens')
          .select('access_token')
          .eq('user_id', user_id)
          .maybeSingle();

        if (tokenData?.access_token) {
          // Revoke token with Google (best effort)
          try {
            await fetch(`https://oauth2.googleapis.com/revoke?token=${tokenData.access_token}`, {
              method: 'POST'
            });
            console.log('Token revoked with Google');
          } catch (revokeErr) {
            console.warn('Failed to revoke token with Google:', revokeErr);
          }
        }

        // Delete from database
        const { error: deleteError } = await supabase
          .from('google_calendar_tokens')
          .delete()
          .eq('user_id', user_id);

        if (deleteError) {
          console.error('Error deleting token:', deleteError);
          throw deleteError;
        }

        console.log('Calendar disconnected for user:', user_id);
        return new Response(JSON.stringify({ success: true }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }

      case 'refresh_token': {
        if (!user_id) {
          throw new Error('Missing user_id');
        }

        const { data: tokenData, error: fetchError } = await supabase
          .from('google_calendar_tokens')
          .select('refresh_token')
          .eq('user_id', user_id)
          .maybeSingle();

        if (fetchError || !tokenData) {
          throw new Error('No token found for user');
        }

        // Refresh with Google
        const refreshResponse = await fetch('https://oauth2.googleapis.com/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            client_id: GOOGLE_CLIENT_ID!,
            client_secret: GOOGLE_CLIENT_SECRET!,
            refresh_token: tokenData.refresh_token,
            grant_type: 'refresh_token'
          })
        });

        const refreshData = await refreshResponse.json();

        if (!refreshResponse.ok) {
          console.error('Token refresh failed:', refreshData);
          throw new Error('Token refresh failed');
        }

        const expiresAt = new Date(Date.now() + refreshData.expires_in * 1000).toISOString();

        // Update in database
        const { error: updateError } = await supabase
          .from('google_calendar_tokens')
          .update({
            access_token: refreshData.access_token,
            token_expires_at: expiresAt,
            updated_at: new Date().toISOString()
          })
          .eq('user_id', user_id);

        if (updateError) {
          throw updateError;
        }

        console.log('Token refreshed for user:', user_id);
        return new Response(JSON.stringify({ 
          access_token: refreshData.access_token,
          expires_at: expiresAt 
        }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        });
      }

      default:
        throw new Error(`Unknown action: ${jsonAction}`);
    }

  } catch (err) {
    console.error('Error in google-calendar-oauth:', err);
    const errorMessage = err instanceof Error ? err.message : 'Unknown error';
    return new Response(JSON.stringify({ error: errorMessage }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
});
