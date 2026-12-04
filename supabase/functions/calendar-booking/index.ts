import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { backfillOrgEmail, type OrgEmailStatus } from "../_shared/pipedrive.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const GOOGLE_CLIENT_ID = Deno.env.get('GOOGLE_CLIENT_ID');
const GOOGLE_CLIENT_SECRET = Deno.env.get('GOOGLE_CLIENT_SECRET');

type SupabaseClient = ReturnType<typeof createClient>;

interface GoogleCalendarDate {
  dateTime?: string;
  date?: string;
}

interface GoogleCalendarEvent {
  id?: string;
  summary?: string;
  start?: GoogleCalendarDate;
  end?: GoogleCalendarDate;
}

interface GoogleCalendarEventInput {
  summary: string;
  description?: string;
  start: { dateTime: string; timeZone: string };
  end: { dateTime: string; timeZone: string };
  attendees?: Array<{ email: string }>;
  reminders?: { useDefault: boolean };
  conferenceData?: {
    createRequest: {
      requestId: string;
      conferenceSolutionKey: { type: string };
    };
  };
}

interface MeetingCalendarSummary {
  id?: string;
  google_event_id?: string | null;
  guest_name?: string | null;
  guest_email?: string | null;
  guest_company?: string | null;
}

interface RepCompanyAssignmentRow {
  id: string;
  company_name: string;
  company_email?: string | null;
  performer_user_id?: string | null;
  scheduled_by_user_id?: string | null;
  client_id: string | null;
  clients?: unknown;
  created_at?: string | null;
  updated_at?: string | null;
  source?: string | null;
}

interface NewRepCompanyAssignment {
  performer_user_id: string | null;
  scheduled_by_user_id: string | null;
  company_name: string;
  company_email: string | null;
  client_id: string;
  source: 'calendar_import';
}

interface RepCompanyAssignmentUpdate {
  updated_at: string;
  performer_user_id?: string;
  client_id?: string;
  company_name?: string;
  company_email?: string | null;
}

interface MeetingUpdate {
  updated_at: string;
  guest_name?: string;
  guest_email?: string;
  guest_company?: string;
  scheduled_at?: string;
  additional_guests?: string[] | null;
  duration_minutes?: number;
  notes?: string;
  performer_user_id?: string;
}

interface PipedriveActivityPayload {
  subject: string;
  type: 'meeting';
  due_date: string;
  due_time: string;
  duration: string;
  done: 0;
  note: string;
  org_id?: number;
  deal_id?: number;
}

interface OAuthTokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isGoogleCalendarDate(value: unknown): value is GoogleCalendarDate {
  return isRecord(value) &&
    (value.dateTime === undefined || typeof value.dateTime === 'string') &&
    (value.date === undefined || typeof value.date === 'string');
}

function isGoogleCalendarEvent(value: unknown): value is GoogleCalendarEvent {
  return isRecord(value) &&
    (value.id === undefined || typeof value.id === 'string') &&
    (value.summary === undefined || typeof value.summary === 'string') &&
    (value.start === undefined || isGoogleCalendarDate(value.start)) &&
    (value.end === undefined || isGoogleCalendarDate(value.end));
}

function readGoogleCalendarEvents(value: unknown): GoogleCalendarEvent[] {
  if (!isRecord(value) || !Array.isArray(value.items)) {
    return [];
  }

  return (value.items as unknown[]).filter(isGoogleCalendarEvent);
}

function getRelatedClientName(value: unknown): string | undefined {
  const relatedClient: unknown = Array.isArray(value) ? value[0] : value;
  if (!isRecord(relatedClient) || typeof relatedClient.name !== 'string') {
    return undefined;
  }

  return relatedClient.name;
}

function isRepCompanyAssignmentRow(value: unknown): value is RepCompanyAssignmentRow {
  return isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.company_name === 'string' &&
    (value.client_id === null || typeof value.client_id === 'string') &&
    (value.company_email === undefined || value.company_email === null || typeof value.company_email === 'string') &&
    (value.performer_user_id === undefined || value.performer_user_id === null || typeof value.performer_user_id === 'string') &&
    (value.scheduled_by_user_id === undefined || value.scheduled_by_user_id === null || typeof value.scheduled_by_user_id === 'string') &&
    (value.created_at === undefined || value.created_at === null || typeof value.created_at === 'string') &&
    (value.updated_at === undefined || value.updated_at === null || typeof value.updated_at === 'string') &&
    (value.source === undefined || value.source === null || typeof value.source === 'string');
}

function isOAuthTokenResponse(value: unknown): value is OAuthTokenResponse {
  return isRecord(value) &&
    (value.access_token === undefined || typeof value.access_token === 'string') &&
    (value.expires_in === undefined || typeof value.expires_in === 'number') &&
    (value.error === undefined || typeof value.error === 'string') &&
    (value.error_description === undefined || typeof value.error_description === 'string');
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    const supabase = createClient(supabaseUrl, supabaseKey);

    const { action, ...params } = await req.json();
    console.log(`Calendar booking action: ${action}`, params);

    switch (action) {
      case 'get_bookable_users':
      case 'get_sales_reps': {
        console.log('[get_bookable_users] Fetching bookable users with parallel queries');
        const startTime = Date.now();
        
        // Get all users with manager or sales_rep role (bookable users)
        const { data: roleData, error: roleError } = await supabase
          .from('user_roles')
          .select('user_id, role')
          .in('role', ['manager', 'sales_rep', 'owner']);

        if (roleError) {
          console.error('Error fetching user roles:', roleError);
          throw roleError;
        }

        const userIds = [...new Set(roleData?.map(r => r.user_id) || [])];
        
        if (userIds.length === 0) {
          return new Response(JSON.stringify({ bookableUsers: [] }), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        }

        // Create a map of user roles
        const userRolesMap = new Map<string, string[]>();
        roleData?.forEach(r => {
          const existing = userRolesMap.get(r.user_id) || [];
          existing.push(r.role);
          userRolesMap.set(r.user_id, existing);
        });

        // OPTIMIZATION: Fetch profiles and calendar tokens in PARALLEL
        const [profilesResult, calendarTokensResult] = await Promise.all([
          supabase
            .from('profiles')
            .select('id, full_name, email, is_active')
            .in('id', userIds)
            .or('is_active.eq.true,is_active.is.null'),
          supabase
            .from('google_calendar_tokens')
            .select('user_id, calendar_id')
            .in('user_id', userIds)
        ]);

        if (profilesResult.error) {
          console.error('Error fetching profiles:', profilesResult.error);
          throw profilesResult.error;
        }

        const profiles = profilesResult.data;
        const calendarTokens = calendarTokensResult.data;
        const connectedUserIds = new Set(calendarTokens?.map(t => t.user_id) || []);

        const formattedUsers = profiles?.map(p => ({
          id: p.id,
          full_name: p.full_name || 'Unknown',
          email: p.email || '',
          is_calendar_connected: connectedUserIds.has(p.id),
          roles: userRolesMap.get(p.id) || []
        })) || [];

        const elapsed = Date.now() - startTime;
        console.log(`[get_bookable_users] Found ${formattedUsers.length} bookable users in ${elapsed}ms`);

        return new Response(JSON.stringify({ bookableUsers: formattedUsers }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      case 'check_company_conflict': {
        // The company conflict-of-interest belongs to the VENDEDOR RESPONSÁVEL (performer),
        // NOT the booker. Accept performerUserId (canonical) or scheduledByUserId (legacy alias).
        const performerUserId = params.performerUserId || params.scheduledByUserId || params.assignedUserId;
        const companyName = params.companyName || '';
        const companyEmail = params.companyEmail || '';

        if (!performerUserId || (!companyName && !companyEmail)) {
          return new Response(JSON.stringify({ hasConflict: false }), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        }

        // Normalize company name for comparison (case-insensitive)
        const normalizedCompany = companyName?.trim().toLowerCase() || '';
        const normalizedEmail = companyEmail?.trim().toLowerCase() || '';

        // Build query to check both company name AND email
        const query = supabase
          .from('rep_company_assignments')
          .select('id, company_name, company_email, client_id, clients(name)')
          .eq('performer_user_id', performerUserId);

        // Check if this performer already has an assignment for this company (by name OR email) with a DIFFERENT client
        const { data: existingAssignments, error } = await query;

        if (error) {
          console.error('Error checking company conflict:', error);
          throw error;
        }

        // Find conflicts - match by company name OR email
        const conflictingAssignment = existingAssignments?.find(assignment => {
          if (assignment.client_id === params.clientId) return false; // Same client, no conflict
          
          // Check company name match (case-insensitive)
          const nameMatch = normalizedCompany && 
            assignment.company_name?.toLowerCase() === normalizedCompany;
          
          // Check email match (case-insensitive)
          const emailMatch = normalizedEmail && 
            assignment.company_email?.toLowerCase() === normalizedEmail;
          
          return nameMatch || emailMatch;
        });

        if (conflictingAssignment) {
          // Conflict found - scheduler is assigned to this company for a different client
          const clientName = getRelatedClientName(conflictingAssignment.clients) || 'Outro cliente';
          const matchType = normalizedEmail && conflictingAssignment.company_email?.toLowerCase() === normalizedEmail 
            ? 'email' 
            : 'company';
          
          console.log(`Conflict found: Performer ${performerUserId} already represents ${conflictingAssignment.company_name} (${conflictingAssignment.company_email}) for ${clientName} - matched by ${matchType}`);
          
          return new Response(JSON.stringify({ 
            hasConflict: true,
            existingClient: clientName,
            existingClientId: conflictingAssignment.client_id,
            companyName: conflictingAssignment.company_name,
            companyEmail: conflictingAssignment.company_email,
            matchType // 'email' or 'company'
          }), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        }

        return new Response(JSON.stringify({ hasConflict: false }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      case 'get_rep_assignments': {
        // Filter by the responsible seller (performer); accept legacy aliases.
        const performerUserId = params.performerUserId || params.scheduledByUserId || params.assignedUserId;

        let query = supabase
          .from('rep_company_assignments')
          .select('*, clients(name)')
          .order('company_name');

        if (performerUserId) {
          query = query.eq('performer_user_id', performerUserId);
        }

        const { data, error } = await query;

        if (error) {
          console.error('Error fetching rep assignments:', error);
          throw error;
        }

        return new Response(JSON.stringify({ assignments: data || [] }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      case 'add_rep_assignment': {
        // The responsible seller (performer). Accept legacy aliases from older callers.
        const performerUserId = params.performerUserId || params.scheduledByUserId || params.assignedUserId;
        const { companyName, companyEmail, clientId, notes } = params;

        const normalizedCompany = companyName.trim().toLowerCase();

        // Check for existing assignment first
        const { data: existing } = await supabase
          .from('rep_company_assignments')
          .select('id')
          .eq('performer_user_id', performerUserId)
          .ilike('company_name', normalizedCompany)
          .maybeSingle();

        if (existing) {
          return new Response(JSON.stringify({ 
            error: 'Assignment already exists',
            success: false 
          }), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        }

        const { data, error } = await supabase
          .from('rep_company_assignments')
          .insert({
            performer_user_id: performerUserId,
            // Manual assignment: the seller is also recorded as the booker (audit / NOT NULL).
            scheduled_by_user_id: performerUserId,
            company_name: normalizedCompany,
            company_email: companyEmail || null,
            client_id: clientId,
            source: 'manual',
            notes: notes || null
          })
          .select()
          .single();

        if (error) {
          console.error('Error adding rep assignment:', error);
          throw error;
        }

        console.log('Rep assignment added:', data.id);

        return new Response(JSON.stringify({ assignment: data, success: true }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      case 'delete_rep_assignment': {
        const { assignmentId } = params;

        const { error } = await supabase
          .from('rep_company_assignments')
          .delete()
          .eq('id', assignmentId);

        if (error) {
          console.error('Error deleting rep assignment:', error);
          throw error;
        }

        console.log('Rep assignment deleted:', assignmentId);

        return new Response(JSON.stringify({ success: true }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      case 'update_rep_assignment': {
        // Reassigning the responsible seller (performer). Accept legacy aliases.
        const performerUserId = params.performerUserId || params.scheduledByUserId || params.assignedUserId;
        const { assignmentId, clientId, companyName, companyEmail } = params;

        if (!assignmentId) {
          throw new Error('Missing assignmentId');
        }

        const updateData: RepCompanyAssignmentUpdate = { updated_at: new Date().toISOString() };
        if (performerUserId) updateData.performer_user_id = performerUserId;
        if (clientId) updateData.client_id = clientId;
        if (companyName !== undefined) updateData.company_name = companyName;
        if (companyEmail !== undefined) updateData.company_email = companyEmail || null;

        const { data, error } = await supabase
          .from('rep_company_assignments')
          .update(updateData)
          .eq('id', assignmentId)
          .select()
          .single();

        if (error) {
          console.error('Error updating rep assignment:', error);
          throw error;
        }

        console.log('Rep assignment updated:', assignmentId);

        return new Response(JSON.stringify({ success: true, assignment: data }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      case 'bulk_delete_rep_assignments': {
        const { assignmentIds } = params;

        if (!assignmentIds || !Array.isArray(assignmentIds) || assignmentIds.length === 0) {
          throw new Error('Missing assignmentIds');
        }

        const { error } = await supabase
          .from('rep_company_assignments')
          .delete()
          .in('id', assignmentIds);

        if (error) throw error;

        console.log(`Bulk deleted ${assignmentIds.length} assignments`);

        return new Response(JSON.stringify({ success: true, deleted: assignmentIds.length }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      case 'check_prior_meetings': {
        // Accept performerUserId (new) or scheduledByUserId (legacy).
        // This is the VENDEDOR RESPONSÁVEL (performer), not who booked the meeting.
        const performerUserId = params.performerUserId || params.scheduledByUserId || params.assignedUserId;
        const { guestEmail, guestCompany } = params;

        // Only search if we have valid search terms
        const hasValidEmail = guestEmail && guestEmail.trim().length > 0;
        // Require at least 4 characters for company search to avoid overly generic matches
        const hasValidCompany = guestCompany && guestCompany.trim().length >= 4;

        if (!performerUserId || (!hasValidEmail && !hasValidCompany)) {
          return new Response(JSON.stringify({ priorMeetings: [] }), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        }

        // Build a more precise query.
        // Filter by performer_user_id (the seller who will run the meeting), NOT
        // scheduled_by_user_id (who created the booking) — otherwise a meeting booked
        // by Demo Person for Alex would never match when checking Alex's prior meetings.
        let query = supabase
          .from('meetings')
          .select('*')
          .eq('performer_user_id', performerUserId)
          .order('scheduled_at', { ascending: false })
          .limit(5);

        // Build OR conditions only for valid search terms
        const conditions: string[] = [];
        
        if (hasValidEmail) {
          // Exact email match (case-insensitive)
          conditions.push(`guest_email.ilike.${guestEmail.trim()}`);
        }
        
        if (hasValidCompany) {
          // Partial company name match to catch variations
          // E.g., "Remedy" will find "Remedy Coffee", "Remedy By Sip", etc.
          conditions.push(`guest_company.ilike.%${guestCompany.trim()}%`);
        }

        if (conditions.length > 0) {
          query = query.or(conditions.join(','));
        }

        const { data: priorMeetings, error } = await query;

        if (error) {
          console.error('Error checking prior meetings:', error);
          throw error;
        }

        console.log(`Found ${priorMeetings?.length || 0} prior meetings for email: ${guestEmail}, company: ${guestCompany}`);

        return new Response(JSON.stringify({ priorMeetings: priorMeetings || [] }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      case 'get_calendar_events': {
        // Accept performerUserId (new) or scheduledByUserId (legacy)
        const scheduledByUserId = params.performerUserId || params.scheduledByUserId || params.assignedUserId;
        const { date, timezone } = params;

        // Check if user has connected their calendar
        const { data: tokenData } = await supabase
          .from('google_calendar_tokens')
          .select('access_token, refresh_token, token_expires_at, calendar_id')
          .eq('user_id', scheduledByUserId)
          .maybeSingle();

        if (!tokenData) {
          return new Response(JSON.stringify({ 
            events: [],
            is_connected: false
          }), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        }

        // Check if token needs refresh
        let accessToken = tokenData.access_token;
        const tokenExpiry = new Date(tokenData.token_expires_at);
        
        if (tokenExpiry < new Date()) {
          try {
            accessToken = await refreshAccessToken(supabase, scheduledByUserId, tokenData.refresh_token);
          } catch (refreshErr) {
            console.error('Token refresh failed:', refreshErr);
            return new Response(JSON.stringify({ 
              events: [],
              is_connected: true,
              warning: 'Token expired, please reconnect'
            }), {
              headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            });
          }
        }

        try {
          const timeMin = new Date(`${date}T00:00:00`).toISOString();
          const timeMax = new Date(`${date}T23:59:59`).toISOString();

          const response = await fetch(
            `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(tokenData.calendar_id || 'primary')}/events?` +
            `timeMin=${encodeURIComponent(timeMin)}&timeMax=${encodeURIComponent(timeMax)}&singleEvents=true&orderBy=startTime`,
            {
              headers: { 'Authorization': `Bearer ${accessToken}` }
            }
          );

          if (!response.ok) {
            const errorText = await response.text();
            console.error('Google Calendar API error:', errorText);
            return new Response(JSON.stringify({ 
              events: [],
              is_connected: true,
              warning: 'Failed to fetch calendar events'
            }), {
              headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            });
          }

          const data: unknown = await response.json();
          const events = readGoogleCalendarEvents(data).map(event => ({
            id: event.id,
            title: event.summary || '(Busy)',
            start: event.start?.dateTime || event.start?.date,
            end: event.end?.dateTime || event.end?.date,
            allDay: !event.start?.dateTime
          }));

          return new Response(JSON.stringify({ 
            events,
            is_connected: true
          }), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        } catch (err) {
          console.error('Error fetching calendar events:', err);
          return new Response(JSON.stringify({ 
            events: [],
            is_connected: true,
            warning: 'Error fetching events'
          }), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        }
      }

      case 'get_week_events': {
        // Accept performerUserId (new) or scheduledByUserId (legacy) - this is the person whose calendar we view
        const calendarUserId = params.performerUserId || params.scheduledByUserId || params.assignedUserId;
        const { weekStart, timezone } = params;
        console.log(`[get_week_events] Fetching week events for performer ${calendarUserId} starting ${weekStart}`);

        // 1. Single query for tokens
        const { data: tokenData } = await supabase
          .from('google_calendar_tokens')
          .select('access_token, refresh_token, token_expires_at, calendar_id')
          .eq('user_id', calendarUserId)
          .maybeSingle();

        if (!tokenData) {
          console.log(`[get_week_events] User ${calendarUserId} has no calendar connected`);
          return new Response(JSON.stringify({ 
            events: [],
            is_connected: false
          }), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        }

        // 2. Single token refresh if needed
        let accessToken = tokenData.access_token;
        const tokenExpiry = new Date(tokenData.token_expires_at);
        
        if (tokenExpiry < new Date()) {
          try {
            console.log(`[get_week_events] Token expired, refreshing...`);
            accessToken = await refreshAccessToken(supabase, calendarUserId, tokenData.refresh_token);
          } catch (refreshErr) {
            console.error('[get_week_events] Token refresh failed:', refreshErr);
            return new Response(JSON.stringify({ 
              events: [],
              is_connected: true,
              warning: 'Token expired, please reconnect'
            }), {
              headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            });
          }
        }

        try {
          // 3. Single Google Calendar API call for the entire week (7 days)
          const startDate = new Date(`${weekStart}T00:00:00`);
          const endDate = new Date(startDate);
          endDate.setDate(endDate.getDate() + 7); // 7 days from start
          
          const timeMin = startDate.toISOString();
          const timeMax = endDate.toISOString();

          console.log(`[get_week_events] Fetching from ${timeMin} to ${timeMax}`);

          const response = await fetch(
            `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(tokenData.calendar_id || 'primary')}/events?` +
            `timeMin=${encodeURIComponent(timeMin)}&timeMax=${encodeURIComponent(timeMax)}&singleEvents=true&orderBy=startTime&maxResults=250`,
            {
              headers: { 'Authorization': `Bearer ${accessToken}` }
            }
          );

          if (!response.ok) {
            const errorText = await response.text();
            console.error('[get_week_events] Google Calendar API error:', errorText);
            return new Response(JSON.stringify({ 
              events: [],
              is_connected: true,
              warning: 'Failed to fetch calendar events'
            }), {
              headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            });
          }

          const data: unknown = await response.json();
          const googleEvents = readGoogleCalendarEvents(data).map(event => ({
            id: event.id,
            title: event.summary || '(Busy)',
            start: event.start?.dateTime || event.start?.date,
            end: event.end?.dateTime || event.end?.date,
            allDay: !event.start?.dateTime
          }));

          // Cross-reference with meetings table to attach meetingId and guest info
          const googleEventIds = googleEvents
            .map(event => event.id)
            .filter((id): id is string => typeof id === 'string' && id.length > 0);
          const meetingsMap: Record<string, MeetingCalendarSummary> = {};
          if (googleEventIds.length > 0) {
            const { data: meetings } = await supabase
              .from('meetings')
              .select('id, google_event_id, guest_name, guest_email, guest_company')
              .in('google_event_id', googleEventIds);
            
            const meetingRows: unknown = meetings;
            if (Array.isArray(meetingRows)) {
              for (const row of meetingRows as unknown[]) {
                if (!isRecord(row) || typeof row.google_event_id !== 'string') {
                  continue;
                }

                meetingsMap[row.google_event_id] = {
                  id: typeof row.id === 'string' ? row.id : undefined,
                  google_event_id: row.google_event_id,
                  guest_name: typeof row.guest_name === 'string' ? row.guest_name : null,
                  guest_email: typeof row.guest_email === 'string' ? row.guest_email : null,
                  guest_company: typeof row.guest_company === 'string' ? row.guest_company : null,
                };
              }
            }
          }

          const events = googleEvents.map(event => {
            const meeting = event.id ? meetingsMap[event.id] : undefined;
            return {
              ...event,
              meetingId: meeting?.id || undefined,
              guestName: meeting?.guest_name || undefined,
              guestEmail: meeting?.guest_email || undefined,
              guestCompany: meeting?.guest_company || undefined,
            };
          });

          console.log(`[get_week_events] Found ${events.length} events for the week`);

          return new Response(JSON.stringify({ 
            events,
            is_connected: true
          }), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        } catch (err) {
          console.error('[get_week_events] Error fetching calendar events:', err);
          return new Response(JSON.stringify({ 
            events: [],
            is_connected: true,
            warning: 'Error fetching events'
          }), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        }
      }

      case 'check_availability': {
        // Accept performerUserId (new) or scheduledByUserId (legacy)
        const scheduledByUserId = params.performerUserId || params.scheduledByUserId || params.assignedUserId;
        const { date, timezone } = params;

        // Check if user has connected their calendar
        const { data: tokenData } = await supabase
          .from('google_calendar_tokens')
          .select('access_token, refresh_token, token_expires_at, calendar_id')
          .eq('user_id', scheduledByUserId)
          .maybeSingle();

        if (!tokenData) {
          console.log('User has not connected calendar, returning mock availability');
          const slots = generateMockSlots(date);
          return new Response(JSON.stringify({ 
            availableSlots: slots, 
            is_real_availability: false,
            warning: 'User has not connected their Google Calendar' 
          }), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        }

        // Check if token needs refresh
        let accessToken = tokenData.access_token;
        const tokenExpiry = new Date(tokenData.token_expires_at);
        
        if (tokenExpiry < new Date()) {
          console.log('Token expired, refreshing...');
          try {
            accessToken = await refreshAccessToken(supabase, scheduledByUserId, tokenData.refresh_token);
          } catch (refreshErr) {
            console.error('Token refresh failed:', refreshErr);
            const slots = generateMockSlots(date);
            return new Response(JSON.stringify({ 
              availableSlots: slots, 
              is_real_availability: false,
              warning: 'Calendar token expired, please reconnect' 
            }), {
              headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            });
          }
        }

        try {
          // Query Google Calendar FreeBusy API
          const timeMin = new Date(`${date}T00:00:00`).toISOString();
          const timeMax = new Date(`${date}T23:59:59`).toISOString();

          const response = await fetch('https://www.googleapis.com/calendar/v3/freeBusy', {
            method: 'POST',
            headers: { 
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${accessToken}`
            },
            body: JSON.stringify({
              timeMin,
              timeMax,
              timeZone: timezone,
              items: [{ id: tokenData.calendar_id || 'primary' }]
            })
          });

          if (!response.ok) {
            const errorText = await response.text();
            console.error('Google Calendar API error:', errorText);
            const slots = generateMockSlots(date);
            return new Response(JSON.stringify({ 
              availableSlots: slots, 
              is_real_availability: false,
              warning: 'Calendar API error' 
            }), {
              headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            });
          }

          const data = await response.json();
          const calendarId = tokenData.calendar_id || 'primary';
          const busySlots = data.calendars?.[calendarId]?.busy || [];
          
          // Generate available slots (9 AM to 6 PM, 30 min intervals)
          const availableSlots = generateAvailableSlots(date, busySlots, timezone);

          return new Response(JSON.stringify({ 
            availableSlots, 
            is_real_availability: true 
          }), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        } catch (calError) {
          console.error('Calendar API error:', calError);
          const slots = generateMockSlots(date);
          return new Response(JSON.stringify({ 
            availableSlots: slots, 
            is_real_availability: false,
            warning: 'Calendar API error' 
          }), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        }
      }

      case 'create_meeting': {
        const scheduledByUserId = params.scheduledByUserId || params.assignedUserId;
        const performerUserId = params.performerUserId;
        const { clientId, guestName, guestEmail, guestCompany, scheduledAt, durationMinutes, timezone, notes, addMeetLink } = params;

        // Validate email format
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!guestEmail || !emailRegex.test(guestEmail.trim())) {
          console.error('[create_meeting] Invalid guest email:', guestEmail);
          return new Response(JSON.stringify({ 
            success: false,
            error: 'Email do convidado inválido. Use o formato: nome@empresa.com' 
          }), {
            status: 400,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        }

        // Normalize email
        const normalizedGuestEmail = guestEmail.trim().toLowerCase();
        console.log('[create_meeting] Using normalized email:', normalizedGuestEmail);

        // === RESERVA DA VAGA ===
        // A linha é gravada ANTES de criar evento no Google e atividade no
        // Pipedrive. Num clique duplo as duas requisições chegam com ~140ms de
        // diferença — antes de a primeira terminar o calendário —, então
        // perguntar "já existe?" com SELECT não veria nada. Quem serializa é o
        // índice único meetings_no_double_booking: a segunda requisição bate
        // aqui, sai por 23505 e não chega a criar convite nem atividade.
        const { data: reservedMeeting, error: reserveError } = await supabase
          .from('meetings')
          .insert({
            client_id: clientId,
            performer_user_id: performerUserId,
            scheduled_by_user_id: scheduledByUserId,
            guest_name: guestName,
            guest_email: normalizedGuestEmail,
            guest_company: guestCompany,
            scheduled_at: scheduledAt,
            duration_minutes: 30, // Always 30 min
            timezone,
            notes,
            status: 'scheduled'
          })
          .select()
          .single();

        if (reserveError) {
          if (reserveError.code === '23505') {
            console.warn('[create_meeting] Duplicate booking blocked:', normalizedGuestEmail, scheduledAt);
            const { data: alreadyThere } = await supabase
              .from('meetings')
              .select()
              .eq('client_id', clientId)
              .eq('guest_email', normalizedGuestEmail)
              .eq('scheduled_at', scheduledAt)
              .eq('performer_user_id', performerUserId)
              .maybeSingle();
            // success: true de propósito — para quem clicou duas vezes, o
            // resultado é o que ele queria: a reunião existe. Erro aqui só
            // assustaria sem motivo.
            return new Response(JSON.stringify({
              success: true,
              duplicate: true,
              meeting: alreadyThere ?? null,
            }), {
              headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            });
          }
          console.error('Error reserving meeting:', reserveError);
          throw reserveError;
        }

        let googleEventId = null;
        let googleEventIdRep = null;
        let calendarEventCreated = false;
        let meetLink = null;
        let calendarError: string | null = null;

        // Get client's calendar to send invites FROM the roastery email
        const { data: clientData } = await supabase
          .from('clients')
          .select('name, google_calendar_access_token, google_calendar_refresh_token, google_calendar_expires_at, google_calendar_email, invite_from_performer')
          .eq('id', clientId)
          .maybeSingle();

        // Get performer (vendedor) email for the internal invite
        const { data: performerProfile } = await supabase
          .from('profiles')
          .select('email, full_name')
          .eq('id', performerUserId)
          .maybeSingle();

        // Check if performer has alternative calendar email configured
        const { data: performerCalendarToken } = await supabase
          .from('google_calendar_tokens')
          .select('calendar_email, calendar_id, access_token, refresh_token, token_expires_at')
          .eq('user_id', performerUserId)
          .maybeSingle();

        // calendar_id vem ANTES do e-mail do perfil: o perfil pode estar num
        // domínio legado (demo@example.com) enquanto o calendário real é outro
        // (demo@example.com). Caindo no perfil, a comparação com o
        // calendário da conta falhava e nascia um convite interno duplicado,
        // ainda por cima endereçado ao domínio antigo.
        const performerCalendarEmail =
          performerCalendarToken?.calendar_email
          || performerCalendarToken?.calendar_id
          || performerProfile?.email;
        console.log(`[create_meeting] INVITE ROUTING DEBUG:`, {
          scheduledByUserId,
          performerUserId,
          performerProfileEmail: performerProfile?.email,
          performerCalendarTokenEmail: performerCalendarToken?.calendar_email,
          resolvedPerformerCalendarEmail: performerCalendarEmail,
          clientCalendarEmail: clientData?.google_calendar_email,
          guestEmail: normalizedGuestEmail,
        });

        // De qual calendário sai o convite do convidado. O organizador de um
        // evento no Google é sempre o dono do calendário onde ele nasce — não dá
        // para definir organizador na API. Então "sair do Demo Person" é, literalmente,
        // criar o evento no calendário do Demo Person.
        //
        // Padrão: calendário DA CONTA, porque o prospect de uma roastery precisa
        // ver o e-mail da roastery (é o modelo de agência). Só contas marcadas
        // com invite_from_performer — a própria SalesOps — convidam pelo
        // calendário de quem vai fazer a reunião.
        let inviteToken: string | null = null;
        let inviteCalendarId = 'primary';
        let convitePeloPerformer = false;

        if (clientData?.invite_from_performer && performerCalendarToken?.access_token) {
          let tk: string | null = performerCalendarToken.access_token;
          const vencido = performerCalendarToken.token_expires_at
            && new Date(performerCalendarToken.token_expires_at) < new Date();
          if (vencido) {
            try {
              tk = performerCalendarToken.refresh_token
                ? await refreshAccessToken(supabase, performerUserId, performerCalendarToken.refresh_token)
                : null;
            } catch (err) {
              console.error('[create_meeting] Refresh do calendário do performer falhou:', err);
              tk = null;
            }
          }
          if (tk) {
            inviteToken = tk;
            inviteCalendarId = performerCalendarToken.calendar_id || 'primary';
            convitePeloPerformer = true;
            console.log(`[create_meeting] Convite sairá do calendário do performer: ${inviteCalendarId}`);
          } else {
            // Sem token utilizável do performer, usar o da conta é melhor que
            // não criar convite nenhum — a reunião não pode ficar sem invite.
            console.warn('[create_meeting] invite_from_performer ligado, mas sem token utilizável do performer; usando o calendário da conta.');
          }
        }

        if (inviteToken || clientData?.google_calendar_access_token) {
          let accessToken = inviteToken ?? clientData.google_calendar_access_token;

          console.log(`[create_meeting] Client ${clientId} has calendar connected: ${clientData?.google_calendar_email}`);

          // Refresh token if expired (só o da conta; o do performer já veio renovado)
          if (!convitePeloPerformer && clientData.google_calendar_expires_at && new Date(clientData.google_calendar_expires_at) < new Date()) {
            console.log('[create_meeting] Client token expired, refreshing...');
            try {
              accessToken = await refreshClientCalendarToken(supabase, clientId, clientData.google_calendar_refresh_token);
              console.log('[create_meeting] Client token refreshed successfully');
            } catch (refreshErr) {
              console.error('[create_meeting] Client token refresh failed:', refreshErr);
              calendarError = `Token expirado e não foi possível renovar: ${refreshErr instanceof Error ? refreshErr.message : 'Erro desconhecido'}`;
              accessToken = null;
            }
          }

          if (accessToken) {
            try {
              const eventStart = new Date(scheduledAt);
              const eventEnd = new Date(eventStart.getTime() + 30 * 60000); // Always 30 min
              const clientName = clientData.name || 'Our Team';

              // Título do evento — e, por tabela, o nome do arquivo de notas que
              // o Gemini cria no Drive ("<título> - data - Anotações do Gemini").
              // Ele carrega DUAS informações porque cada uma resolve um problema:
              //
              //   nome da CONTA  → o drive-meeting-sync roteia a nota procurando
              //                    o nome da conta dentro do título; sem ele a
              //                    nota é DESCARTADA ("título sem conta
              //                    reconhecida"), não só mal nomeada.
              //   EMPRESA do convidado → sem ela, vinte reuniões da mesma conta
              //                    viram vinte arquivos idênticos no Drive, que
              //                    foi exatamente a reclamação.
              //
              // Formato "A <> B", convenção comum em vendas e que lê bem para o
              // prospect. Na conta própria o convidado vê a PESSOA (o convite sai
              // do calendário dela), mas o nome da conta fica entre parênteses
              // para o roteamento não se perder.
              const empresaConvidado = (guestCompany || guestName || '').trim();
              const ladoDaCasa = clientData.invite_from_performer && performerProfile?.full_name
                ? `${performerProfile.full_name} (${clientName})`
                : clientName;
              const tituloEvento = empresaConvidado
                ? `${ladoDaCasa} <> ${empresaConvidado}`
                : ladoDaCasa;
              
              // Detailed timezone logging
              console.log('[create_meeting] Timezone conversion details:', {
                inputScheduledAt: scheduledAt,
                inputTimezone: timezone,
                eventStartISO: eventStart.toISOString(),
                eventEndISO: eventEnd.toISOString(),
                googleCalendarPayload: {
                  startDateTime: eventStart.toISOString(),
                  startTimeZone: timezone,
                  endDateTime: eventEnd.toISOString(),
                  endTimeZone: timezone
                }
              });

              // Check if performer email matches client calendar email (avoid duplicate invite)
              const isPerformerSameAsClientCalendar = performerCalendarEmail?.toLowerCase() === clientData.google_calendar_email?.toLowerCase();
              
              if (isPerformerSameAsClientCalendar) {
                console.log('[create_meeting] Performer email matches client calendar email, will skip separate performer event');
              }

              // EVENT 1: Invite to GUEST (coffee shop sees roastery email only)
              // If rep is same as client calendar, add rep as attendee here so they see the event
              const guestEventBody: GoogleCalendarEventInput = {
                summary: tituloEvento,
                description: notes || `Meeting scheduled via ${clientName}`,
                start: {
                  dateTime: eventStart.toISOString(),
                  timeZone: timezone
                },
                end: {
                  dateTime: eventEnd.toISOString(),
                  timeZone: timezone
                },
                attendees: [{ email: normalizedGuestEmail }],
                reminders: {
                  useDefault: true
                }
              };

              // Add Google Meet conference link to guest invite
              if (addMeetLink) {
                guestEventBody.conferenceData = {
                  createRequest: {
                    requestId: `salesops-guest-${Date.now()}`,
                    conferenceSolutionKey: {
                      type: 'hangoutsMeet'
                    }
                  }
                };
              }

              const guestEventResponse = await fetch(
                `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(inviteCalendarId)}/events?sendUpdates=all&conferenceDataVersion=1`,
                {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${accessToken}`
                  },
                  body: JSON.stringify(guestEventBody)
                }
              );

              if (guestEventResponse.ok) {
                const guestEventData = await guestEventResponse.json();
                googleEventId = guestEventData.id;
                calendarEventCreated = true;
                meetLink = guestEventData.hangoutLink || guestEventData.conferenceData?.entryPoints?.[0]?.uri || null;
                console.log('Guest calendar event created:', googleEventId, 'Meet link:', meetLink);
              } else {
                const errorText = await guestEventResponse.text();
                console.error('Failed to create guest calendar event:', errorText);
                calendarError = `Falha ao criar evento no Google Calendar: ${errorText}`;
              }

              // EVENT 2: Invite to PERFORMER (vendedor - internal notification)
              // SKIP if performer email is the same as client calendar email (avoid duplicate)
              // SAFEGUARD: also skip if performerCalendarEmail somehow equals the guest email
              // Quando o convite já nasceu no calendário do performer, ele é o
              // ORGANIZADOR: a reunião está na agenda dele por definição, e um
              // segundo evento seria duplicata.
              if (!convitePeloPerformer && performerCalendarEmail && !isPerformerSameAsClientCalendar && performerCalendarEmail.toLowerCase() !== normalizedGuestEmail) {
                console.log(`[create_meeting] EVENT 2: Sending performer invite to ${performerCalendarEmail}`);
                const performerEventBody: GoogleCalendarEventInput = {
                  summary: `Meeting with ${guestName} (${guestCompany})`,
                  description: `Meeting booked via SalesOps\n\nGuest: ${guestName}\nCompany: ${guestCompany}\nEmail: ${guestEmail}${meetLink ? `\n\nMeet Link: ${meetLink}` : ''}${notes ? `\n\nNotes: ${notes}` : ''}`,
                  start: {
                    dateTime: eventStart.toISOString(),
                    timeZone: timezone
                  },
                  end: {
                    dateTime: eventEnd.toISOString(),
                    timeZone: timezone
                  },
                  attendees: [
                    { email: performerCalendarEmail }
                  ],
                  reminders: {
                    useDefault: true
                  }
                };

                // Add same Meet link to performer invite if available
                if (meetLink) {
                  performerEventBody.description = `${performerEventBody.description}\n\nJoin: ${meetLink}`;
                }

                const performerEventResponse = await fetch(
                  `https://www.googleapis.com/calendar/v3/calendars/primary/events?sendUpdates=all`,
                  {
                    method: 'POST',
                    headers: {
                      'Content-Type': 'application/json',
                      'Authorization': `Bearer ${accessToken}`
                    },
                    body: JSON.stringify(performerEventBody)
                  }
                );

                if (performerEventResponse.ok) {
                  const performerEventData = await performerEventResponse.json();
                  googleEventIdRep = performerEventData.id;
                  console.log('Performer calendar event created:', googleEventIdRep);
                } else {
                  const errorText = await performerEventResponse.text();
                  console.error('Failed to create performer calendar event:', errorText);
                }
              } else if (convitePeloPerformer) {
                console.log('[create_meeting] Skipped performer event - o performer é o organizador do convite');
              } else if (isPerformerSameAsClientCalendar) {
                console.log('[create_meeting] Skipped performer event - performer email matches client calendar, event already in their calendar');
              }
            } catch (eventErr) {
              console.error('Error creating calendar events:', eventErr);
              calendarError = `Erro ao criar eventos: ${eventErr instanceof Error ? eventErr.message : 'Erro desconhecido'}`;
            }
          }
        } else {
          console.log(`Client ${clientId} calendar not connected, skipping calendar invites`);
        }

        // A linha já existe (reserva lá em cima); aqui só completamos o que
        // veio do Google. Falha aqui não descarta a reunião: ficar sem
        // google_event_id é ruim, jogar fora um agendamento com convite já
        // enviado é pior.
        const { data: updatedMeeting, error: updateError } = await supabase
          .from('meetings')
          .update({
            notes: meetLink ? `${notes || ''}\n\nMeet Link: ${meetLink}`.trim() : notes,
            google_event_id: googleEventId,
            google_event_id_rep: googleEventIdRep,
          })
          .eq('id', reservedMeeting.id)
          .select()
          .single();

        if (updateError) {
          console.error('Error updating meeting with calendar data:', updateError);
        }

        const meeting = updatedMeeting ?? reservedMeeting;

        console.log('Meeting created:', meeting.id, 'Guest event:', googleEventId, 'Performer event:', googleEventIdRep);

        // === PIPEDRIVE ACTIVITY CREATION ===
        let pipedriveActivityId: string | null = null;
        let pipedriveError: string | null = null;
        let pipedriveOrgFound = false;
        let pipedriveDealFound = false;
        let orgEmailStatus: OrgEmailStatus | null = null;

        // Check if client has Pipedrive configured
        const { data: clientPipedriveData } = await supabase
          .from('clients')
          .select('pipedrive_api_key')
          .eq('id', clientId)
          .single();

        if (clientPipedriveData?.pipedrive_api_key) {
          const pipedriveApiKey = clientPipedriveData.pipedrive_api_key;
          const pipedriveBaseUrl = 'https://api.pipedrive.com/v1';
          
          try {
            let orgId: number | null = null;
            let dealId: number | null = null;
            
            // 1. Search for organization by email in Pipedrive
            if (normalizedGuestEmail) {
              const searchResponse = await fetch(
                `${pipedriveBaseUrl}/organizations/search?term=${encodeURIComponent(normalizedGuestEmail)}&fields=custom_fields,notes,email&exact_match=true&api_token=${pipedriveApiKey}`
              );
              const searchData = await searchResponse.json();
              
              if (searchData.success && searchData.data?.items?.length > 0) {
                const orgItem = searchData.data.items[0].item;
                orgId = orgItem.id;
                pipedriveOrgFound = true;
                console.log(`[Pipedrive] Found organization ${orgId} for email ${normalizedGuestEmail}`);
                
                // 2. Find OPEN deal for this organization in local cache
                const { data: orgDeals } = await supabase
                  .from('pipedrive_deals')
                  .select('pipedrive_id')
                  .eq('client_id', clientId)
                  .eq('org_pipedrive_id', String(orgId))
                  .eq('status', 'open')
                  .order('pipedrive_add_time', { ascending: false })
                  .limit(1);
                
                if (orgDeals?.[0]) {
                  dealId = parseInt(orgDeals[0].pipedrive_id);
                  pipedriveDealFound = true;
                  console.log(`[Pipedrive] Found open deal ${dealId} for org ${orgId}`);
                } else {
                  // Fallback: search deals via Pipedrive API if not in cache
                  console.log(`[Pipedrive] No deal in cache for org ${orgId}, checking API...`);
                  const dealsResponse = await fetch(
                    `${pipedriveBaseUrl}/organizations/${orgId}/deals?status=open&api_token=${pipedriveApiKey}`
                  );
                  const dealsData = await dealsResponse.json();
                  
                  if (dealsData.success && dealsData.data?.length > 0) {
                    dealId = dealsData.data[0].id;
                    pipedriveDealFound = true;
                    console.log(`[Pipedrive] Found open deal ${dealId} via API for org ${orgId}`);
                  }
                }
              } else {
                console.log(`[Pipedrive] Organization not found for email ${normalizedGuestEmail}`);
              }
            }
            
            // 3. Create activity in Pipedrive
            const scheduledDate = new Date(scheduledAt);
            const dueDate = scheduledDate.toISOString().split('T')[0]; // YYYY-MM-DD
            const dueTime = scheduledDate.toTimeString().substring(0, 5); // HH:MM local
            
            const activityPayload: PipedriveActivityPayload = {
              subject: `Meeting: ${guestName}${guestCompany ? ` - ${guestCompany}` : ''}`,
              type: 'meeting',
              due_date: dueDate,
              due_time: dueTime,
              duration: '00:30',
              done: 0,
              note: `Agendado via SalesOps\n${notes || ''}${meetLink ? `\n\nMeet Link: ${meetLink}` : ''}`.trim()
            };
            
            if (orgId) activityPayload.org_id = orgId;
            if (dealId) activityPayload.deal_id = dealId;
            
            console.log('[Pipedrive] Creating activity with payload:', JSON.stringify(activityPayload));
            
            const activityResponse = await fetch(
              `${pipedriveBaseUrl}/activities?api_token=${pipedriveApiKey}`,
              {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(activityPayload)
              }
            );
            
            const activityData = await activityResponse.json();
            
            if (activityData.success) {
              pipedriveActivityId = String(activityData.data.id);
              console.log(`[Pipedrive] Created activity ${pipedriveActivityId} for meeting ${meeting.id}`);
              
              // 4. Update meeting with pipedrive_activity_id
              await supabase
                .from('meetings')
                .update({ pipedrive_activity_id: pipedriveActivityId })
                .eq('id', meeting.id);
              
              // 5. Save to local pipedrive_activities cache
              await supabase
                .from('pipedrive_activities')
                .insert({
                  client_id: clientId,
                  pipedrive_id: pipedriveActivityId,
                  deal_pipedrive_id: dealId ? String(dealId) : null,
                  type: 'meeting',
                  subject: activityPayload.subject,
                  due_date: dueDate,
                  done: false
                });
            } else {
              pipedriveError = activityData.error || 'Falha ao criar atividade';
              console.error('[Pipedrive] Failed to create activity:', activityData);
            }

            // 6. Backfill do e-mail da organizacao SO quando ha deal vinculado.
            // Aproveita o e-mail da reuniao para completar o cadastro da org,
            // sem sobrescrever um e-mail ja existente.
            if (orgId && pipedriveDealFound) {
              const r = await backfillOrgEmail({
                supabase,
                clientId,
                pipedriveApiKey,
                orgPipedriveId: orgId,
                email: normalizedGuestEmail,
              });
              orgEmailStatus = r.status;
              console.log('[create_meeting] org email backfill:', JSON.stringify(r));
            }
          } catch (pipedriveErr) {
            pipedriveError = pipedriveErr instanceof Error ? pipedriveErr.message : 'Erro desconhecido';
            console.error('[Pipedrive] Error creating activity:', pipedriveErr);
            // Don't fail the meeting creation due to Pipedrive errors
          }
        }

        // Auto-create rep_company_assignment if client is specified
        if (clientId && guestCompany) {
          const normalizedCompany = guestCompany.trim().toLowerCase();
          
          // Check if assignment already exists for the responsible seller (performer)
          const { data: existingAssignment } = await supabase
            .from('rep_company_assignments')
            .select('id')
            .eq('performer_user_id', performerUserId)
            .ilike('company_name', normalizedCompany)
            .maybeSingle();

          if (!existingAssignment) {
            // Create new assignment. performer_user_id = vendedor responsável;
            // scheduled_by_user_id = quem agendou (audit) — here we have both distinctly.
            const { error: assignmentError } = await supabase
              .from('rep_company_assignments')
              .insert({
                performer_user_id: performerUserId,
                scheduled_by_user_id: scheduledByUserId,
                company_name: normalizedCompany,
                company_email: guestEmail,
                client_id: clientId,
                first_meeting_id: meeting.id,
                source: 'automatic'
              });

            if (assignmentError) {
              console.error('Error creating rep assignment:', assignmentError);
              // Don't throw - meeting was created successfully
            } else {
              console.log('Auto-created rep assignment for:', normalizedCompany);
            }
          }
        }

        return new Response(JSON.stringify({ 
          meeting,
          calendar_event_created: calendarEventCreated,
          calendar_error: calendarError,
          meet_link: meetLink,
          guest_event_id: googleEventId,
          performer_event_id: googleEventIdRep,
          pipedrive_activity_created: !!pipedriveActivityId,
          pipedrive_activity_id: pipedriveActivityId,
          pipedrive_error: pipedriveError,
          pipedrive_org_found: pipedriveOrgFound,
          pipedrive_deal_found: pipedriveDealFound,
          org_email_status: orgEmailStatus
        }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      case 'get_client_calendars': {
        // OPTIMIZED: Lazy token refresh - just return status, don't refresh tokens here
        // This reduces load time from 2-5s to ~200ms
        console.log('[get_client_calendars] Fetching client calendars (lazy mode - no token refresh)');
        const startTime = Date.now();
        
        const { data: clientsData, error } = await supabase
          .from('clients')
          .select('id, name, google_calendar_email, google_calendar_access_token, google_calendar_expires_at, google_calendar_refresh_token')
          .eq('is_active', true)
          .order('name');

        if (error) throw error;

        // Just check status - DO NOT refresh tokens here (will be refreshed on-demand when needed)
        const clientCalendars = (clientsData || []).map(c => {
          const isConnected = !!c.google_calendar_access_token;
          const isExpired = isConnected && c.google_calendar_expires_at 
            ? new Date(c.google_calendar_expires_at) < new Date() 
            : false;
          // Mark as needing reconnect if expired but no refresh token
          const needsReconnect = isExpired && !c.google_calendar_refresh_token;
          
          return {
            id: c.id,
            name: c.name,
            email: c.google_calendar_email,
            isConnected,
            isExpired,
            needsReconnect
          };
        });

        const elapsed = Date.now() - startTime;
        console.log(`[get_client_calendars] Returned ${clientCalendars.length} clients in ${elapsed}ms`);

        return new Response(JSON.stringify({ clientCalendars }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      case 'refresh_client_calendars': {
        // Force refresh all client calendar tokens that are about to expire
        const { data: clientsData, error } = await supabase
          .from('clients')
          .select('id, name, google_calendar_email, google_calendar_refresh_token, google_calendar_expires_at')
          .eq('is_active', true)
          .not('google_calendar_refresh_token', 'is', null);

        if (error) throw error;

        const results: { id: string; name: string; success: boolean; error?: string }[] = [];
        
        for (const c of (clientsData || [])) {
          const isExpired = c.google_calendar_expires_at ? new Date(c.google_calendar_expires_at) < new Date() : true;
          
          if (isExpired && c.google_calendar_refresh_token) {
            try {
              await refreshClientCalendarToken(supabase, c.id, c.google_calendar_refresh_token);
              results.push({ id: c.id, name: c.name, success: true });
            } catch (refreshErr) {
              results.push({ 
                id: c.id, 
                name: c.name, 
                success: false, 
                error: refreshErr instanceof Error ? refreshErr.message : 'Unknown error' 
              });
            }
          }
        }

        return new Response(JSON.stringify({ results }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      case 'connect_client_calendar': {
        const { clientId, code, redirectUri } = params;

        if (!clientId || !code) {
          throw new Error('Missing clientId or authorization code');
        }

        // Exchange code for tokens
        const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            client_id: GOOGLE_CLIENT_ID!,
            client_secret: GOOGLE_CLIENT_SECRET!,
            code,
            redirect_uri: redirectUri || `${Deno.env.get('SUPABASE_URL')}/functions/v1/google-calendar-oauth`,
            grant_type: 'authorization_code'
          })
        });

        const tokenData = await tokenResponse.json();

        if (!tokenResponse.ok) {
          console.error('Token exchange failed:', tokenData);
          throw new Error('Failed to exchange code for tokens');
        }

        // Get user info to get the email
        const userInfoResponse = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
          headers: { 'Authorization': `Bearer ${tokenData.access_token}` }
        });
        const userInfo = await userInfoResponse.json();

        const expiresAt = new Date(Date.now() + tokenData.expires_in * 1000).toISOString();

        // Update client with calendar tokens
        const { error: updateError } = await supabase
          .from('clients')
          .update({
            google_calendar_email: userInfo.email,
            google_calendar_access_token: tokenData.access_token,
            google_calendar_refresh_token: tokenData.refresh_token,
            google_calendar_expires_at: expiresAt
          })
          .eq('id', clientId);

        if (updateError) throw updateError;

        console.log(`Connected calendar ${userInfo.email} to client ${clientId}`);

        return new Response(JSON.stringify({ success: true, email: userInfo.email }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      case 'disconnect_client_calendar': {
        const { clientId } = params;

        const { error } = await supabase
          .from('clients')
          .update({
            google_calendar_email: null,
            google_calendar_access_token: null,
            google_calendar_refresh_token: null,
            google_calendar_expires_at: null
          })
          .eq('id', clientId);

        if (error) throw error;

        return new Response(JSON.stringify({ success: true }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      case 'bulk_update_rep_assignments': {
        const { assignmentIds } = params;
        // Reassign the responsible seller (performer). Accept legacy aliases.
        const newPerformerUserId = params.newPerformerUserId || params.newScheduledByUserId || params.newSalesRepId;

        if (!assignmentIds || !Array.isArray(assignmentIds) || assignmentIds.length === 0 || !newPerformerUserId) {
          throw new Error('Missing assignmentIds or newPerformerUserId');
        }

        const { data, error } = await supabase
          .from('rep_company_assignments')
          .update({ performer_user_id: newPerformerUserId, updated_at: new Date().toISOString() })
          .in('id', assignmentIds)
          .select();

        if (error) throw error;

        console.log(`Bulk updated ${data?.length || 0} assignments to performer ${newPerformerUserId}`);

        return new Response(JSON.stringify({ success: true, updated: data?.length || 0 }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      case 'import_calendar_history': {
        const scheduledByUserId = params.scheduledByUserId;
        const { clientId, startDate, endDate, calendarSource, calendarClientId } = params;

        if (!clientId || !startDate || !endDate) {
          throw new Error('Missing required params: clientId, startDate, endDate');
        }

        let accessToken: string;
        let calendarId = 'primary';
        let tokenUserId: string | null = null;

        // Determine calendar source
        if (calendarSource === 'client' && calendarClientId) {
          // Use client's connected calendar
          const { data: clientData } = await supabase
            .from('clients')
            .select('google_calendar_access_token, google_calendar_refresh_token, google_calendar_expires_at, google_calendar_email')
            .eq('id', calendarClientId)
            .maybeSingle();

          if (!clientData?.google_calendar_access_token) {
            return new Response(JSON.stringify({ 
              error: 'Client calendar not connected',
              imported: 0 
            }), {
              headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            });
          }

          accessToken = clientData.google_calendar_access_token;
          
          // Check if token needs refresh
          if (clientData.google_calendar_expires_at && new Date(clientData.google_calendar_expires_at) < new Date()) {
            try {
              accessToken = await refreshClientCalendarToken(supabase, calendarClientId, clientData.google_calendar_refresh_token);
            } catch (refreshErr) {
              console.error('Client token refresh failed:', refreshErr);
              return new Response(JSON.stringify({ 
                error: 'Client calendar token expired, please reconnect',
                imported: 0 
              }), {
                headers: { ...corsHeaders, 'Content-Type': 'application/json' },
              });
            }
          }
        } else if (scheduledByUserId) {
          // Use scheduler's connected calendar (original behavior)
          const { data: tokenData } = await supabase
            .from('google_calendar_tokens')
            .select('access_token, refresh_token, token_expires_at, calendar_id')
            .eq('user_id', scheduledByUserId)
            .maybeSingle();

          if (!tokenData) {
            return new Response(JSON.stringify({ 
              error: 'Calendar not connected',
              imported: 0 
            }), {
              headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            });
          }

          tokenUserId = scheduledByUserId;
          accessToken = tokenData.access_token;
          calendarId = tokenData.calendar_id || 'primary';
          
          // Refresh token if needed
          const tokenExpiry = new Date(tokenData.token_expires_at);
          if (tokenExpiry < new Date()) {
            try {
              accessToken = await refreshAccessToken(supabase, scheduledByUserId, tokenData.refresh_token);
            } catch (refreshErr) {
              console.error('Token refresh failed:', refreshErr);
              return new Response(JSON.stringify({ 
                error: 'Token expired, please reconnect calendar',
                imported: 0 
              }), {
                headers: { ...corsHeaders, 'Content-Type': 'application/json' },
              });
            }
          }
        } else {
          throw new Error('Must provide either scheduledByUserId or calendarSource=client with calendarClientId');
        }

        // The scheduledByUserId for assignments - use provided one or null if importing from client calendar
        const assignmentSchedulerId = scheduledByUserId || null;

        try {
          const timeMin = new Date(`${startDate}T00:00:00`).toISOString();
          const timeMax = new Date(`${endDate}T23:59:59`).toISOString();

          // Fetch all calendar events in the date range
          const response = await fetch(
            `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events?` +
            `timeMin=${encodeURIComponent(timeMin)}&timeMax=${encodeURIComponent(timeMax)}&singleEvents=true&orderBy=startTime&maxResults=500`,
            {
              headers: { 'Authorization': `Bearer ${accessToken}` }
            }
          );

          if (!response.ok) {
            const errorText = await response.text();
            console.error('Google Calendar API error:', errorText);
            return new Response(JSON.stringify({ 
              error: 'Failed to fetch calendar events',
              imported: 0 
            }), {
              headers: { ...corsHeaders, 'Content-Type': 'application/json' },
            });
          }

          const data = await response.json();
          const events = data.items || [];
          
          console.log(`Found ${events.length} calendar events to process`);

          // Extract unique companies from events
          const companiesMap = new Map<string, { name: string; email: string | null }>();

          for (const event of events) {
            // Skip events without attendees (probably personal events)
            if (!event.attendees || event.attendees.length === 0) continue;
            
            // Skip declined/cancelled events
            if (event.status === 'cancelled') continue;

            for (const attendee of event.attendees) {
              // Skip the rep's own email and any @google.com addresses (resources)
              if (attendee.self || attendee.email?.includes('@google.com') || attendee.email?.includes('@resource.calendar.google.com')) continue;
              
              const email = attendee.email?.toLowerCase() || '';
              if (!email) continue;

              // Extract company from email domain
              const domain = email.split('@')[1];
              if (!domain || domain.includes('gmail') || domain.includes('hotmail') || domain.includes('outlook') || domain.includes('yahoo') || domain.includes('icloud')) {
                // For personal emails, use display name or email as company
                const companyName = attendee.displayName || email.split('@')[0];
                const key = companyName.toLowerCase();
                if (!companiesMap.has(key)) {
                  companiesMap.set(key, { name: companyName, email });
                }
              } else {
                // Use domain as company name
                const companyName = domain.split('.')[0];
                const key = companyName.toLowerCase();
                if (!companiesMap.has(key)) {
                  companiesMap.set(key, { name: companyName, email });
                }
              }
            }
          }

          console.log(`Extracted ${companiesMap.size} unique companies`);

          // Get existing assignments for THIS client only (to check exact duplicates)
          const { data: existingForClient } = await supabase
            .from('rep_company_assignments')
            .select('company_name, company_email, scheduled_by_user_id')
            .eq('client_id', clientId);

          const existingForClientSet = new Set(
            (existingForClient || []).map(a => a.company_name?.toLowerCase())
          );

          // Get ALL assignments across ALL clients (to detect conflicts)
          const { data: allAssignments } = await supabase
            .from('rep_company_assignments')
            .select('id, company_name, company_email, performer_user_id, scheduled_by_user_id, client_id, clients(name)');

          // Build a map of company -> existing assignments (across all clients)
          const companyAssignmentsMap = new Map<string, RepCompanyAssignmentRow[]>();
          const assignmentRows: unknown = allAssignments;
          for (const row of Array.isArray(assignmentRows) ? assignmentRows as unknown[] : []) {
            if (!isRepCompanyAssignmentRow(row)) {
              continue;
            }

            const a = row;
            const key = a.company_name.toLowerCase();
            if (!companyAssignmentsMap.has(key)) {
              companyAssignmentsMap.set(key, []);
            }
            companyAssignmentsMap.get(key)!.push(a);
          }

          // Create new assignments and detect conflicts
          let importedCount = 0;
          const newAssignments: NewRepCompanyAssignment[] = [];
          const importedIds: string[] = [];
          const skippedExisting: string[] = [];
          const conflicts: Array<{
            companyName: string;
            companyEmail: string | null;
            newClientId: string;
            newClientName: string;
            existingAssignments: Array<{
              id: string;
              clientId: string;
              clientName: string;
              scheduledByUserId: string;
            }>;
          }> = [];

          // Get client name for the import target
          const { data: targetClient } = await supabase
            .from('clients')
            .select('name')
            .eq('id', clientId)
            .single();

          for (const [key, company] of companiesMap) {
            // Check if already exists for THIS client
            if (existingForClientSet.has(key)) {
              skippedExisting.push(company.name);
              continue;
            }

            // Check if this company exists for OTHER clients (potential conflict)
            const existingAssignmentsForCompany = companyAssignmentsMap.get(key) || [];
            const otherClientAssignments = existingAssignmentsForCompany.filter(a => a.client_id !== clientId);

            if (otherClientAssignments.length > 0 && assignmentSchedulerId) {
              // Check if the same performer (seller) already handles this company for another client
              const conflictingAssignments = otherClientAssignments.filter(a => a.performer_user_id === assignmentSchedulerId);

              if (conflictingAssignments.length > 0) {
                conflicts.push({
                  companyName: company.name,
                  companyEmail: company.email,
                  newClientId: clientId,
                  newClientName: targetClient?.name || 'Unknown',
                  existingAssignments: conflictingAssignments.map(a => ({
                    id: a.id,
                    clientId: a.client_id,
                    clientName: getRelatedClientName(a.clients) || 'Unknown',
                    scheduledByUserId: a.performer_user_id
                  }))
                });
              }
            }

            // Always create the assignment (new constraint allows same company for different clients).
            // The calendar owner is the responsible seller (performer); also recorded as booker.
            newAssignments.push({
              performer_user_id: assignmentSchedulerId,
              scheduled_by_user_id: assignmentSchedulerId,
              company_name: company.name.toLowerCase(),
              company_email: company.email,
              client_id: clientId,
              source: 'calendar_import'
            });
          }

          if (newAssignments.length > 0) {
            const { data: inserted, error: insertError } = await supabase
              .from('rep_company_assignments')
              .insert(newAssignments)
              .select();

            if (insertError) {
              console.error('Error inserting assignments:', insertError);
            } else {
              importedCount = inserted?.length || 0;
              importedIds.push(...(inserted?.map(i => i.id) || []));
            }
          }

          console.log(`Imported ${importedCount} new company assignments, ${conflicts.length} conflicts detected`);

          return new Response(JSON.stringify({ 
            success: true,
            imported: importedCount,
            importedIds,
            totalEventsFound: events.length,
            uniqueCompaniesFound: companiesMap.size,
            skippedExisting: skippedExisting.length,
            conflicts
          }), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        } catch (calError) {
          console.error('Calendar import error:', calError);
          return new Response(JSON.stringify({ 
            error: 'Calendar API error',
            imported: 0 
          }), {
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        }
      }

      case 'get_aggregated_companies': {
        // Get all assignments grouped by company
        const { data: assignments, error } = await supabase
          .from('rep_company_assignments')
          .select('*, clients(name)')
          .order('company_name');

        if (error) {
          console.error('Error fetching assignments:', error);
          throw error;
        }

        // Get meeting counts per company
        const { data: meetings } = await supabase
          .from('meetings')
          .select('guest_company, guest_email');

        // Build a map of company name/email to meeting count
        const meetingCountMap = new Map<string, number>();
        for (const meeting of (meetings || [])) {
          const key = meeting.guest_company?.toLowerCase() || '';
          meetingCountMap.set(key, (meetingCountMap.get(key) || 0) + 1);
          if (meeting.guest_email) {
            const emailKey = meeting.guest_email.toLowerCase();
            meetingCountMap.set(emailKey, (meetingCountMap.get(emailKey) || 0) + 1);
          }
        }

        // Get all rep profiles — keyed by the responsible seller (performer)
        const repIds = [...new Set(assignments?.map(a => a.performer_user_id || a.scheduled_by_user_id) || [])];
        const { data: profiles } = await supabase
          .from('profiles')
          .select('id, full_name, email')
          .in('id', repIds.length > 0 ? repIds : ['none']);

        const profileMap = new Map(profiles?.map(p => [p.id, p]) || []);

        // Group by company name (normalized)
        const companiesMap = new Map<string, {
          companyName: string;
          companyEmail: string | null;
          assignments: Array<{
            id: string;
            clientId: string;
            clientName: string;
            repId: string;
            repName: string;
            createdAt: string;
            updatedAt: string;
            source: string;
          }>;
          totalMeetings: number;
        }>();

        for (const assignment of (assignments || [])) {
          const key = assignment.company_name?.toLowerCase() || '';
          const responsibleUserId = assignment.performer_user_id || assignment.scheduled_by_user_id;
          const profile = profileMap.get(responsibleUserId);
          
          // Get meeting count for this company (by name and email)
          let meetingCount = meetingCountMap.get(key) || 0;
          if (assignment.company_email) {
            const emailCount = meetingCountMap.get(assignment.company_email.toLowerCase()) || 0;
            meetingCount = Math.max(meetingCount, emailCount); // Use the higher count to avoid double-counting
          }
          
          if (!companiesMap.has(key)) {
            companiesMap.set(key, {
              companyName: assignment.company_name,
              companyEmail: assignment.company_email,
              assignments: [],
              totalMeetings: meetingCount
            });
          }

          companiesMap.get(key)!.assignments.push({
            id: assignment.id,
            clientId: assignment.client_id,
            clientName: getRelatedClientName(assignment.clients) || 'Unknown',
            repId: responsibleUserId,
            repName: profile?.full_name || profile?.email || 'Unknown',
            createdAt: assignment.created_at,
            updatedAt: assignment.updated_at || assignment.created_at,
            source: assignment.source
          });
        }

        // Convert to array and sort by number of clients (descending)
        const companies = Array.from(companiesMap.values())
          .sort((a, b) => b.assignments.length - a.assignments.length);

        return new Response(JSON.stringify({ companies }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      case 'get_google_client_id': {
        return new Response(JSON.stringify({ clientId: GOOGLE_CLIENT_ID }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      case 'update_meeting': {
        const { meetingId, newScheduledAt, timezone: updateTimezone, userId } = params;

        if (!meetingId || !newScheduledAt) {
          throw new Error('Missing meetingId or newScheduledAt');
        }

        // 1. Fetch the full meeting before updating
        const { data: existingMeeting, error: fetchErr } = await supabase
          .from('meetings')
          .select('id, scheduled_at, status, google_event_id, google_event_id_rep, client_id, performer_user_id, scheduled_by_user_id, duration_minutes, timezone')
          .eq('id', meetingId)
          .single();

        if (fetchErr || !existingMeeting) throw fetchErr || new Error('Meeting not found');

        const previousStatus = existingMeeting.status || 'scheduled';
        const previousScheduledAt = existingMeeting.scheduled_at;
        const meetingTimezone = updateTimezone || existingMeeting.timezone || 'America/Sao_Paulo';
        const durationMinutes = existingMeeting.duration_minutes || 30;

        // 2. Update the meeting in database with rescheduled status
        const { data: meeting, error } = await supabase
          .from('meetings')
          .update({
            scheduled_at: newScheduledAt,
            status: 'rescheduled',
            updated_at: new Date().toISOString()
          })
          .eq('id', meetingId)
          .select()
          .single();

        if (error) throw error;

        // 3. Log the status change
        const reasonText = `Reagendada de ${new Date(previousScheduledAt).toLocaleString('pt-BR', { timeZone: meetingTimezone })} para ${new Date(newScheduledAt).toLocaleString('pt-BR', { timeZone: meetingTimezone })}`;
        await supabase.from('meeting_status_logs').insert({
          meeting_id: meetingId,
          previous_status: previousStatus,
          new_status: 'rescheduled',
          changed_by_user_id: userId || null,
          reason: reasonText,
        });

        console.log('[update_meeting] Status logged:', previousStatus, '->', 'rescheduled');

        // 4. Calculate new start/end times for Google Calendar
        const newStart = new Date(newScheduledAt);
        const newEnd = new Date(newStart.getTime() + durationMinutes * 60 * 1000);

        // 5. Update Google Calendar event on client's calendar
        if (existingMeeting.google_event_id && existingMeeting.client_id) {
          console.log('[update_meeting] Updating client Google Calendar event...');
          const { data: clientData } = await supabase
            .from('clients')
            .select('google_calendar_access_token, google_calendar_refresh_token, google_calendar_expires_at')
            .eq('id', existingMeeting.client_id)
            .single();

          if (clientData?.google_calendar_access_token) {
            let accessToken = clientData.google_calendar_access_token;

            if (clientData.google_calendar_expires_at && new Date(clientData.google_calendar_expires_at) < new Date()) {
              try {
                accessToken = await refreshClientCalendarToken(supabase, existingMeeting.client_id, clientData.google_calendar_refresh_token);
              } catch (refreshErr) {
                console.error('[update_meeting] Client token refresh failed:', refreshErr);
                accessToken = null;
              }
            }

            if (accessToken) {
              try {
                const patchRes = await fetch(
                  `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(existingMeeting.google_event_id)}`,
                  {
                    method: 'PATCH',
                    headers: {
                      'Authorization': `Bearer ${accessToken}`,
                      'Content-Type': 'application/json',
                    },
                    body: JSON.stringify({
                      start: { dateTime: newStart.toISOString(), timeZone: meetingTimezone },
                      end: { dateTime: newEnd.toISOString(), timeZone: meetingTimezone },
                    }),
                  }
                );
                if (patchRes.ok) {
                  console.log('[update_meeting] Client calendar event updated');
                } else {
                  const errText = await patchRes.text();
                  console.error('[update_meeting] Client calendar PATCH failed:', patchRes.status, errText);
                }
              } catch (calErr) {
                console.error('[update_meeting] Error updating client calendar:', calErr);
              }
            }
          }
        }

        // 6. Update Google Calendar event on performer's (vendedor) calendar
        if (existingMeeting.google_event_id_rep && existingMeeting.performer_user_id) {
          console.log('[update_meeting] Updating performer Google Calendar event...');
          const { data: repTokenData } = await supabase
            .from('google_calendar_tokens')
            .select('access_token, refresh_token, token_expires_at, calendar_id')
            .eq('user_id', existingMeeting.performer_user_id)
            .single();

          if (repTokenData?.access_token) {
            let repAccessToken = repTokenData.access_token;

            if (repTokenData.token_expires_at && new Date(repTokenData.token_expires_at) < new Date()) {
              try {
                repAccessToken = await refreshAccessToken(supabase, existingMeeting.performer_user_id, repTokenData.refresh_token);
              } catch (refreshErr) {
                console.error('[update_meeting] Rep token refresh failed:', refreshErr);
                repAccessToken = null;
              }
            }

            if (repAccessToken) {
              try {
                const calendarId = repTokenData.calendar_id || 'primary';
                const repEventId = existingMeeting.google_event_id_rep || existingMeeting.google_event_id;
                const repPatchRes = await fetch(
                  `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(repEventId)}`,
                  {
                    method: 'PATCH',
                    headers: {
                      'Authorization': `Bearer ${repAccessToken}`,
                      'Content-Type': 'application/json',
                    },
                    body: JSON.stringify({
                      start: { dateTime: newStart.toISOString(), timeZone: meetingTimezone },
                      end: { dateTime: newEnd.toISOString(), timeZone: meetingTimezone },
                    }),
                  }
                );
                if (repPatchRes.ok) {
                  console.log('[update_meeting] Rep calendar event updated');
                } else {
                  const errText = await repPatchRes.text();
                  console.error('[update_meeting] Rep calendar PATCH failed:', repPatchRes.status, errText);
                }
              } catch (calErr) {
                console.error('[update_meeting] Error updating rep calendar:', calErr);
              }
            }
          }
        }

        console.log('[update_meeting] Meeting rescheduled:', meetingId, 'to', newScheduledAt);

        return new Response(JSON.stringify({ success: true, meeting }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      case 'cancel_meeting': {
        const { meetingId, status = 'cancelled' } = params;

        const { data: meeting, error } = await supabase
          .from('meetings')
          .update({ status, updated_at: new Date().toISOString() })
          .eq('id', meetingId)
          .select()
          .single();

        if (error) throw error;

        console.log('Meeting cancelled:', meetingId);

        return new Response(JSON.stringify({ success: true, meeting }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      case 'delete_meeting': {
        const { meetingId } = params;
        
        if (!meetingId) {
          throw new Error('Missing meetingId');
        }

        console.log(`[delete_meeting] Starting deletion for meeting ${meetingId}`);

        // 1. Fetch meeting to get google_event_id, client_id and sales_rep_id
        const { data: meeting, error: fetchError } = await supabase
          .from('meetings')
          .select('id, google_event_id, google_event_id_rep, client_id, performer_user_id, scheduled_by_user_id')
          .eq('id', meetingId)
          .single();

        if (fetchError) {
          console.error('[delete_meeting] Error fetching meeting:', fetchError);
          throw fetchError;
        }

        if (!meeting) {
          throw new Error('Meeting not found');
        }

        let calendarEventDeleted = false;
        let calendarError: string | null = null;

        // 2. If meeting has a google_event_id, try to delete from Google Calendar
        if (meeting.google_event_id && meeting.client_id) {
          console.log(`[delete_meeting] Meeting has google_event_id: ${meeting.google_event_id}, attempting calendar deletion`);

          // Fetch client's Google Calendar credentials
          const { data: clientData } = await supabase
            .from('clients')
            .select('google_calendar_access_token, google_calendar_refresh_token, google_calendar_expires_at')
            .eq('id', meeting.client_id)
            .single();

          if (clientData?.google_calendar_access_token) {
            let accessToken = clientData.google_calendar_access_token;

            // Refresh token if expired
            if (clientData.google_calendar_expires_at && new Date(clientData.google_calendar_expires_at) < new Date()) {
              console.log('[delete_meeting] Client token expired, refreshing...');
              try {
                accessToken = await refreshClientCalendarToken(supabase, meeting.client_id, clientData.google_calendar_refresh_token);
                console.log('[delete_meeting] Client token refreshed successfully');
              } catch (refreshErr) {
                console.error('[delete_meeting] Client token refresh failed:', refreshErr);
                calendarError = `Token expirado e não foi possível renovar`;
                accessToken = null;
              }
            }

            if (accessToken) {
              try {
                const deleteResponse = await fetch(
                  `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(meeting.google_event_id)}`,
                  {
                    method: 'DELETE',
                    headers: {
                      'Authorization': `Bearer ${accessToken}`
                    }
                  }
                );

                if (deleteResponse.ok || deleteResponse.status === 204) {
                  calendarEventDeleted = true;
                  console.log(`[delete_meeting] Google Calendar event deleted: ${meeting.google_event_id}`);
                } else if (deleteResponse.status === 404 || deleteResponse.status === 410) {
                  // Event already deleted or gone - consider this a success
                  calendarEventDeleted = true;
                  console.log(`[delete_meeting] Google Calendar event already deleted (${deleteResponse.status}): ${meeting.google_event_id}`);
                } else {
                  const errorText = await deleteResponse.text();
                  console.error(`[delete_meeting] Failed to delete calendar event (${deleteResponse.status}):`, errorText);
                  calendarError = `Falha ao deletar evento do calendário: ${deleteResponse.status}`;
                }
              } catch (calErr) {
                console.error('[delete_meeting] Error deleting calendar event:', calErr);
                calendarError = `Erro ao deletar evento: ${calErr instanceof Error ? calErr.message : 'Erro desconhecido'}`;
              }
            }
          } else {
            console.log('[delete_meeting] Client has no Google Calendar connected, skipping calendar deletion');
          }
        } else {
          console.log('[delete_meeting] Meeting has no google_event_id, skipping calendar deletion');
        }

        // 2b. Also try to delete from performer's (vendedor) calendar
        if (meeting.google_event_id_rep && meeting.performer_user_id) {
          console.log(`[delete_meeting] Attempting to delete from performer calendar: ${meeting.performer_user_id}`);
          
          // Fetch performer's Google Calendar credentials
          const { data: repTokenData } = await supabase
            .from('google_calendar_tokens')
            .select('access_token, refresh_token, token_expires_at, calendar_id')
            .eq('user_id', meeting.performer_user_id)
            .single();
          
          if (repTokenData?.access_token) {
            let repAccessToken = repTokenData.access_token;
            
            // Refresh token if expired
            if (repTokenData.token_expires_at && new Date(repTokenData.token_expires_at) < new Date()) {
              console.log('[delete_meeting] Performer token expired, refreshing...');
              try {
                repAccessToken = await refreshAccessToken(supabase, meeting.performer_user_id, repTokenData.refresh_token);
                console.log('[delete_meeting] Rep token refreshed successfully');
              } catch (refreshErr) {
                console.error('[delete_meeting] Rep token refresh failed:', refreshErr);
                repAccessToken = null;
              }
            }
            
            if (repAccessToken) {
              try {
                const calendarId = repTokenData.calendar_id || 'primary';
                const repEventId = meeting.google_event_id_rep || meeting.google_event_id;
                const repDeleteResponse = await fetch(
                  `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(repEventId)}`,
                  {
                    method: 'DELETE',
                    headers: { 'Authorization': `Bearer ${repAccessToken}` }
                  }
                );
                
                if (repDeleteResponse.ok || repDeleteResponse.status === 204 || repDeleteResponse.status === 404 || repDeleteResponse.status === 410) {
                  console.log(`[delete_meeting] Event deleted from performer calendar: ${meeting.performer_user_id}`);
                } else {
                  console.warn(`[delete_meeting] Failed to delete from rep calendar (${repDeleteResponse.status})`);
                }
              } catch (repErr) {
                console.error('[delete_meeting] Error deleting from rep calendar:', repErr);
              }
            }
          } else {
            console.log('[delete_meeting] Performer has no connected calendar, skipping');
          }
        }

        // 3. Delete meeting from database (always proceed even if calendar deletion failed)
        const { error: deleteError } = await supabase
          .from('meetings')
          .delete()
          .eq('id', meetingId);

        if (deleteError) {
          console.error('[delete_meeting] Error deleting meeting from database:', deleteError);
          throw deleteError;
        }

        console.log(`[delete_meeting] Meeting ${meetingId} deleted from database. Calendar event deleted: ${calendarEventDeleted}`);

        return new Response(JSON.stringify({ 
          success: true, 
          calendar_event_deleted: calendarEventDeleted,
          calendar_error: calendarError
        }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      case 'link_meeting_deal': {
        const { meetingId, dealPipedriveId } = params;

        if (!meetingId) {
          throw new Error('Missing meetingId');
        }

        console.log(`[link_meeting_deal] Linking meeting ${meetingId} to deal ${dealPipedriveId || 'none'}`);

        // 1. Fetch meeting to get client_id and pipedrive_activity_id
        const { data: meeting, error: meetingError } = await supabase
          .from('meetings')
          .select('id, client_id, pipedrive_activity_id')
          .eq('id', meetingId)
          .single();

        if (meetingError || !meeting) {
          console.error('[link_meeting_deal] Meeting not found:', meetingError);
          throw new Error('Meeting not found');
        }

        // 2. Update meeting with pipedrive_deal_id
        const { error: updateMeetingError } = await supabase
          .from('meetings')
          .update({ pipedrive_deal_id: dealPipedriveId || null })
          .eq('id', meetingId);

        if (updateMeetingError) {
          console.error('[link_meeting_deal] Error updating meeting:', updateMeetingError);
          throw updateMeetingError;
        }

        let pipedriveUpdated = false;
        let pipedriveError: string | null = null;
        let orgEmailStatus: OrgEmailStatus | null = null;

        // 3. If there's a Pipedrive activity, update it in Pipedrive
        if (meeting.pipedrive_activity_id && dealPipedriveId) {
          try {
            // Get client's Pipedrive API key
            const { data: client } = await supabase
              .from('clients')
              .select('pipedrive_api_key')
              .eq('id', meeting.client_id)
              .single();

            if (client?.pipedrive_api_key) {
              console.log(`[link_meeting_deal] Updating Pipedrive activity ${meeting.pipedrive_activity_id} with deal ${dealPipedriveId}`);
              
              const pipedriveResponse = await fetch(
                `https://api.pipedrive.com/v1/activities/${meeting.pipedrive_activity_id}?api_token=${client.pipedrive_api_key}`,
                {
                  method: 'PUT',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ deal_id: parseInt(dealPipedriveId) })
                }
              );

              if (pipedriveResponse.ok) {
                pipedriveUpdated = true;
                console.log('[link_meeting_deal] Pipedrive activity updated successfully');
              } else {
                const errorData = await pipedriveResponse.text();
                console.error('[link_meeting_deal] Pipedrive API error:', errorData);
                pipedriveError = 'Failed to update Pipedrive activity';
              }
            } else {
              console.log('[link_meeting_deal] Client has no Pipedrive API key');
            }
          } catch (err) {
            console.error('[link_meeting_deal] Error updating Pipedrive:', err);
            pipedriveError = err instanceof Error ? err.message : 'Unknown error';
          }
        }

        // 4. Update local pipedrive_activities cache if we have an activity ID
        if (meeting.pipedrive_activity_id) {
          await supabase
            .from('pipedrive_activities')
            .update({ deal_pipedrive_id: dealPipedriveId || null })
            .eq('pipedrive_id', meeting.pipedrive_activity_id);
        }

        // 5. Backfill do e-mail da organizacao do deal recem-vinculado.
        // Resolve a org a partir do deal no mirror e completa o cadastro sem
        // sobrescrever. Nao-bloqueante: o vinculo ja foi gravado acima.
        if (dealPipedriveId) {
          try {
            const { data: clientForBackfill } = await supabase
              .from('clients')
              .select('pipedrive_api_key')
              .eq('id', meeting.client_id)
              .single();

            if (clientForBackfill?.pipedrive_api_key) {
              const { data: dealRow } = await supabase
                .from('pipedrive_deals')
                .select('org_pipedrive_id')
                .eq('client_id', meeting.client_id)
                .eq('pipedrive_id', String(dealPipedriveId))
                .maybeSingle();

              const { data: meetingFull } = await supabase
                .from('meetings')
                .select('guest_email')
                .eq('id', meetingId)
                .maybeSingle();

              if (dealRow?.org_pipedrive_id && meetingFull?.guest_email) {
                const r = await backfillOrgEmail({
                  supabase,
                  clientId: meeting.client_id,
                  pipedriveApiKey: clientForBackfill.pipedrive_api_key,
                  orgPipedriveId: dealRow.org_pipedrive_id,
                  email: String(meetingFull.guest_email).trim().toLowerCase(),
                });
                orgEmailStatus = r.status;
                console.log('[link_meeting_deal] org email backfill:', JSON.stringify(r));
              } else {
                orgEmailStatus = 'skipped_no_org';
              }
            }
          } catch (backfillErr) {
            console.error('[link_meeting_deal] org email backfill error:', backfillErr);
            orgEmailStatus = 'error';
          }
        }

        console.log(`[link_meeting_deal] Complete. Meeting updated: true, Pipedrive updated: ${pipedriveUpdated}`);

        return new Response(JSON.stringify({
          success: true,
          pipedrive_updated: pipedriveUpdated,
          pipedrive_error: pipedriveError,
          org_email_status: orgEmailStatus
        }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      case 'update_meeting_details': {
        const { 
          meetingId, 
          guestName, 
          guestEmail, 
          guestCompany, 
          scheduledAt, 
          timezone: updateTimezone,
          additionalGuests,
          durationMinutes,
          notes: meetingNotes,
        } = params;
        const performerUserId = params.performerUserId;

        if (!meetingId) {
          throw new Error('Missing meetingId');
        }

        console.log(`[update_meeting_details] Updating meeting ${meetingId}`);

        // Normalize email
        const normalizedGuestEmail = guestEmail?.trim().toLowerCase() || '';

        // 1. Fetch current meeting
        const { data: meeting, error: fetchError } = await supabase
          .from('meetings')
          .select('id, google_event_id, google_event_id_rep, client_id, performer_user_id, scheduled_by_user_id, guest_name, guest_email, guest_company, scheduled_at, duration_minutes, timezone, notes')
          .eq('id', meetingId)
          .single();

        if (fetchError || !meeting) {
          console.error('[update_meeting_details] Meeting not found:', fetchError);
          throw new Error('Meeting not found');
        }

        // Troca de vendedor exige RECRIAR o convite interno (EVENT 2): o evento
        // atual vive na agenda do cliente com o vendedor ANTIGO como attendee,
        // entao nao existe na agenda do novo — nao da para so dar PATCH nele.
        const performerChanged =
          !!performerUserId && performerUserId !== meeting.performer_user_id;
        if (performerChanged) {
          console.log(
            `[update_meeting_details] Performer changed: ${meeting.performer_user_id} -> ${performerUserId}`,
          );
        }

        // 2. Update meeting in database
        const updateData: MeetingUpdate = {
          updated_at: new Date().toISOString(),
        };

        if (guestName !== undefined) updateData.guest_name = guestName;
        if (guestEmail !== undefined) updateData.guest_email = normalizedGuestEmail;
        if (guestCompany !== undefined) updateData.guest_company = guestCompany;
        if (scheduledAt !== undefined) updateData.scheduled_at = scheduledAt;
        if (additionalGuests !== undefined) updateData.additional_guests = additionalGuests;
        if (durationMinutes !== undefined) updateData.duration_minutes = durationMinutes;
        if (meetingNotes !== undefined) updateData.notes = meetingNotes;
        if (performerUserId !== undefined) updateData.performer_user_id = performerUserId;

        const { error: updateError } = await supabase
          .from('meetings')
          .update(updateData)
          .eq('id', meetingId);

        if (updateError) {
          console.error('[update_meeting_details] Error updating meeting:', updateError);
          throw updateError;
        }

        console.log('[update_meeting_details] Meeting updated in database');

        let calendarUpdated = false;
        let calendarError: string | null = null;
        // Resultado do convite do vendedor, reportado para a UI nao mostrar
        // "sincronizado" quando a agenda dele nao foi atualizada.
        let performerInviteSent = false;
        let oldPerformerEventDeleted = false;
        let performerCalendarError: string | null = null;

        // 3. Update Google Calendar if event exists
        if (meeting.google_event_id && meeting.client_id) {
          console.log(`[update_meeting_details] Updating Google Calendar event: ${meeting.google_event_id}`);

          // Fetch client's Google Calendar credentials
          const { data: clientData } = await supabase
            .from('clients')
            .select('google_calendar_access_token, google_calendar_refresh_token, google_calendar_expires_at, google_calendar_email')
            .eq('id', meeting.client_id)
            .single();

          // Declarado no escopo externo: o convite do vendedor (passo 4) roda
          // com o MESMO token do cliente, fora deste if.
          let accessToken: string | null = null;
          if (clientData?.google_calendar_access_token) {
            accessToken = clientData.google_calendar_access_token;

            // Refresh token if expired
            if (clientData.google_calendar_expires_at && new Date(clientData.google_calendar_expires_at) < new Date()) {
              console.log('[update_meeting_details] Client token expired, refreshing...');
              try {
                accessToken = await refreshClientCalendarToken(supabase, meeting.client_id, clientData.google_calendar_refresh_token);
              } catch (refreshErr) {
                console.error('[update_meeting_details] Token refresh failed:', refreshErr);
                calendarError = 'Token expired, please reconnect calendar';
              }
            }

            if (accessToken && !calendarError) {
              try {
                // Build event update body
                const eventStart = new Date(scheduledAt || meeting.scheduled_at);
                const effectiveDuration = durationMinutes || meeting.duration_minutes || 30;
                const eventEnd = new Date(eventStart.getTime() + effectiveDuration * 60 * 1000);
                const tz = updateTimezone || meeting.timezone || 'America/Sao_Paulo';

                const finalGuestName = guestName !== undefined ? guestName : meeting.guest_name;
                const finalGuestCompany = guestCompany !== undefined ? guestCompany : meeting.guest_company;
                const finalGuestEmail = normalizedGuestEmail || meeting.guest_email;

                // Build attendees list
                const attendees: { email: string }[] = [];
                if (finalGuestEmail) {
                  attendees.push({ email: finalGuestEmail });
                }
                if (additionalGuests && Array.isArray(additionalGuests)) {
                  additionalGuests.forEach((email: string) => {
                    if (email && email.trim()) {
                      attendees.push({ email: email.trim().toLowerCase() });
                    }
                  });
                }

                // Extract meet link from notes if exists
                let meetLink = '';
                const meetLinkMatch = meeting.notes?.match(/Meet Link:\s*(https?:\/\/[^\s]+)/i);
                if (meetLinkMatch) {
                  meetLink = meetLinkMatch[1];
                }

                const eventBody = {
                  summary: `Meeting with ${finalGuestName || 'Guest'} (${finalGuestCompany || 'Company'})`,
                  description: `Meeting scheduled via SalesOps\n\nGuest: ${finalGuestName || ''}\nCompany: ${finalGuestCompany || ''}\nEmail: ${finalGuestEmail || ''}${additionalGuests?.length ? `\n\nAdditional Guests: ${additionalGuests.join(', ')}` : ''}${meetLink ? `\n\nMeet Link: ${meetLink}` : ''}`,
                  start: {
                    dateTime: eventStart.toISOString(),
                    timeZone: tz,
                  },
                  end: {
                    dateTime: eventEnd.toISOString(),
                    timeZone: tz,
                  },
                  attendees,
                };

                const patchResponse = await fetch(
                  `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(meeting.google_event_id)}?sendUpdates=all`,
                  {
                    method: 'PATCH',
                    headers: {
                      'Content-Type': 'application/json',
                      'Authorization': `Bearer ${accessToken}`,
                    },
                    body: JSON.stringify(eventBody),
                  }
                );

                if (patchResponse.ok) {
                  calendarUpdated = true;
                  console.log('[update_meeting_details] Google Calendar event updated successfully');
                } else {
                  const errorText = await patchResponse.text();
                  console.error('[update_meeting_details] Failed to update calendar event:', errorText);
                  calendarError = 'Failed to update calendar event';
                }
              } catch (calErr) {
                console.error('[update_meeting_details] Error updating calendar:', calErr);
                calendarError = calErr instanceof Error ? calErr.message : 'Unknown calendar error';
              }
            }
          } else {
            console.log('[update_meeting_details] Client has no calendar connected');
          }

          // 4. Convite do VENDEDOR (EVENT 2). Esse evento vive na agenda do
          // CLIENTE com o vendedor como attendee (mesmo desenho do
          // create_meeting), entao tudo aqui usa o token do CLIENTE. Usar o
          // token do vendedor era o bug: o evento nao existe na agenda dele.
          const effectivePerformerId = performerUserId || meeting.performer_user_id;
          if (accessToken && !calendarError && effectivePerformerId) {
            try {
              const eventStart = new Date(scheduledAt || meeting.scheduled_at);
              const effectiveDuration = durationMinutes || meeting.duration_minutes || 30;
              const eventEnd = new Date(eventStart.getTime() + effectiveDuration * 60 * 1000);
              const tz = updateTimezone || meeting.timezone || 'America/Sao_Paulo';

              const finalGuestName = guestName !== undefined ? guestName : meeting.guest_name;
              const finalGuestCompany = guestCompany !== undefined ? guestCompany : meeting.guest_company;
              const finalGuestEmail = normalizedGuestEmail || meeting.guest_email;

              const performerEventBody: GoogleCalendarEventInput = {
                summary: `Meeting with ${finalGuestName || 'Guest'} (${finalGuestCompany || 'Company'})`,
                start: { dateTime: eventStart.toISOString(), timeZone: tz },
                end: { dateTime: eventEnd.toISOString(), timeZone: tz },
              };

              if (performerChanged) {
                // 4a. Cancela o convite do vendedor ANTIGO (sendUpdates=all avisa
                // o cancelamento). 404/410 = ja nao existe, tratamos como sucesso,
                // igual ao delete_meeting.
                if (meeting.google_event_id_rep) {
                  const repDeleteResponse = await fetch(
                    `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(meeting.google_event_id_rep)}?sendUpdates=all`,
                    { method: 'DELETE', headers: { 'Authorization': `Bearer ${accessToken}` } },
                  );
                  if (
                    repDeleteResponse.ok ||
                    repDeleteResponse.status === 204 ||
                    repDeleteResponse.status === 404 ||
                    repDeleteResponse.status === 410
                  ) {
                    oldPerformerEventDeleted = true;
                    console.log('[update_meeting_details] Old performer event deleted');
                  } else {
                    console.warn(
                      `[update_meeting_details] Failed to delete old performer event (${repDeleteResponse.status})`,
                    );
                    performerCalendarError = 'Falha ao remover o convite do vendedor anterior';
                  }
                }

                // 4b. Convida o NOVO vendedor com um evento novo.
                const newPerformerEmail = await resolvePerformerCalendarEmail(
                  supabase,
                  effectivePerformerId,
                );
                // Mesmos guardas do create_meeting: nao duplicar quando o e-mail
                // do vendedor for o da propria agenda do cliente ou o do convidado.
                const sameAsClientCalendar =
                  !!newPerformerEmail &&
                  newPerformerEmail.toLowerCase() === clientData?.google_calendar_email?.toLowerCase();
                const sameAsGuest =
                  !!newPerformerEmail && newPerformerEmail.toLowerCase() === (finalGuestEmail || '').toLowerCase();

                if (!newPerformerEmail) {
                  performerCalendarError = 'Vendedor sem e-mail para receber o convite';
                } else if (sameAsClientCalendar || sameAsGuest) {
                  // Ja esta na agenda por outro evento — limpamos a referencia.
                  await supabase
                    .from('meetings')
                    .update({ google_event_id_rep: null })
                    .eq('id', meetingId);
                  performerInviteSent = true;
                  console.log('[update_meeting_details] Performer already on calendar, skipped invite');
                } else {
                  performerEventBody.description = `Meeting booked via SalesOps\n\nGuest: ${finalGuestName || ''}\nCompany: ${finalGuestCompany || ''}\nEmail: ${finalGuestEmail || ''}`;
                  performerEventBody.attendees = [{ email: newPerformerEmail }];
                  performerEventBody.reminders = { useDefault: true };

                  const repCreateResponse = await fetch(
                    'https://www.googleapis.com/calendar/v3/calendars/primary/events?sendUpdates=all',
                    {
                      method: 'POST',
                      headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${accessToken}`,
                      },
                      body: JSON.stringify(performerEventBody),
                    },
                  );

                  if (repCreateResponse.ok) {
                    const created = await repCreateResponse.json();
                    await supabase
                      .from('meetings')
                      .update({ google_event_id_rep: created.id })
                      .eq('id', meetingId);
                    performerInviteSent = true;
                    console.log(`[update_meeting_details] New performer invited: ${newPerformerEmail}`);
                  } else {
                    const errText = await repCreateResponse.text();
                    console.error('[update_meeting_details] Failed to invite new performer:', errText);
                    performerCalendarError = 'Falha ao enviar o convite ao novo vendedor';
                  }
                }
              } else if (meeting.google_event_id_rep) {
                // Mesmo vendedor: so acerta data/hora/titulo do convite existente.
                const repPatchResponse = await fetch(
                  `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(meeting.google_event_id_rep)}?sendUpdates=all`,
                  {
                    method: 'PATCH',
                    headers: {
                      'Content-Type': 'application/json',
                      'Authorization': `Bearer ${accessToken}`,
                    },
                    body: JSON.stringify(performerEventBody),
                  },
                );

                if (repPatchResponse.ok) {
                  console.log('[update_meeting_details] Performer event updated successfully');
                } else {
                  console.warn(
                    `[update_meeting_details] Failed to update performer event (${repPatchResponse.status})`,
                  );
                  performerCalendarError = 'Falha ao atualizar o convite do vendedor';
                }
              }
            } catch (repErr) {
              console.error('[update_meeting_details] Error handling performer calendar:', repErr);
              performerCalendarError =
                repErr instanceof Error ? repErr.message : 'Erro ao atualizar o convite do vendedor';
            }
          }
        }

        console.log(
          `[update_meeting_details] Complete. Calendar updated: ${calendarUpdated}, performer changed: ${performerChanged}, invite sent: ${performerInviteSent}`,
        );

        return new Response(JSON.stringify({
          success: true,
          calendar_updated: calendarUpdated,
          calendar_error: calendarError,
          performer_changed: performerChanged,
          performer_invite_sent: performerInviteSent,
          old_performer_event_deleted: oldPerformerEventDeleted,
          performer_calendar_error: performerCalendarError,
        }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      default:
        throw new Error(`Unknown action: ${action}`);
    }
  } catch (error) {
    console.error('Calendar booking error:', error);
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    return new Response(JSON.stringify({ error: errorMessage }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});

// E-mail usado para convidar o vendedor no EVENT 2 (o convite interno). Prioriza
// o calendar_email configurado no google_calendar_tokens e cai no e-mail do
// perfil — mesma resolucao aplicada em create_meeting.
async function resolvePerformerCalendarEmail(
  supabase: SupabaseClient,
  performerUserId: string,
): Promise<string | null> {
  const [{ data: profile }, { data: calendarToken }] = await Promise.all([
    supabase.from('profiles').select('email').eq('id', performerUserId).maybeSingle(),
    supabase
      .from('google_calendar_tokens')
      .select('calendar_email')
      .eq('user_id', performerUserId)
      .maybeSingle(),
  ]);
  return calendarToken?.calendar_email || profile?.email || null;
}

async function refreshAccessToken(supabase: SupabaseClient, userId: string, refreshToken: string): Promise<string> {
  console.log(`[Token Refresh] Attempting to refresh token for user ${userId}`);
  
  const refreshResponse = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: GOOGLE_CLIENT_ID!,
      client_secret: GOOGLE_CLIENT_SECRET!,
      refresh_token: refreshToken,
      grant_type: 'refresh_token'
    })
  });

  const refreshValue: unknown = await refreshResponse.json();
  if (!isOAuthTokenResponse(refreshValue)) {
    throw new Error('Invalid token refresh response');
  }
  const refreshData = refreshValue;

  if (!refreshResponse.ok) {
    console.error(`[Token Refresh FAILED] User ${userId} - Status: ${refreshResponse.status}`, {
      error: refreshData.error,
      error_description: refreshData.error_description,
      timestamp: new Date().toISOString()
    });
    throw new Error(`Token refresh failed: ${refreshData.error_description || refreshData.error || 'Unknown error'}`);
  }

  if (typeof refreshData.access_token !== 'string' || typeof refreshData.expires_in !== 'number') {
    throw new Error('Token refresh response is missing token data');
  }

  const expiresAt = new Date(Date.now() + refreshData.expires_in * 1000).toISOString();
  console.log(`[Token Refresh SUCCESS] User ${userId} - New expiry: ${expiresAt}`);

  const { error: updateError } = await supabase
    .from('google_calendar_tokens')
    .update({
      access_token: refreshData.access_token,
      token_expires_at: expiresAt,
      updated_at: new Date().toISOString()
    })
    .eq('user_id', userId);

  if (updateError) {
    console.error(`[Token Refresh] Failed to save new token for user ${userId}:`, updateError);
  }

  return refreshData.access_token;
}

async function refreshClientCalendarToken(supabase: SupabaseClient, clientId: string, refreshToken: string): Promise<string> {
  console.log(`[Client Token Refresh] Attempting to refresh token for client ${clientId}`);
  
  const refreshResponse = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: GOOGLE_CLIENT_ID!,
      client_secret: GOOGLE_CLIENT_SECRET!,
      refresh_token: refreshToken,
      grant_type: 'refresh_token'
    })
  });

  const refreshValue: unknown = await refreshResponse.json();
  if (!isOAuthTokenResponse(refreshValue)) {
    throw new Error('Invalid client token refresh response');
  }
  const refreshData = refreshValue;

  if (!refreshResponse.ok) {
    console.error(`[Client Token Refresh FAILED] Client ${clientId} - Status: ${refreshResponse.status}`, {
      error: refreshData.error,
      error_description: refreshData.error_description,
      timestamp: new Date().toISOString()
    });
    throw new Error(`Client token refresh failed: ${refreshData.error_description || refreshData.error || 'Unknown error'}`);
  }

  if (typeof refreshData.access_token !== 'string' || typeof refreshData.expires_in !== 'number') {
    throw new Error('Client token refresh response is missing token data');
  }

  const expiresAt = new Date(Date.now() + refreshData.expires_in * 1000).toISOString();
  console.log(`[Client Token Refresh SUCCESS] Client ${clientId} - New expiry: ${expiresAt}`);

  const { error: updateError } = await supabase
    .from('clients')
    .update({
      google_calendar_access_token: refreshData.access_token,
      google_calendar_expires_at: expiresAt
    })
    .eq('id', clientId);

  if (updateError) {
    console.error(`[Client Token Refresh] Failed to save new token for client ${clientId}:`, updateError);
  }

  return refreshData.access_token;
}

function generateMockSlots(date: string): string[] {
  const slots: string[] = [];
  for (let hour = 9; hour < 18; hour++) {
    slots.push(`${date}T${hour.toString().padStart(2, '0')}:00:00`);
    slots.push(`${date}T${hour.toString().padStart(2, '0')}:30:00`);
  }
  return slots;
}

function generateAvailableSlots(date: string, busySlots: { start: string; end: string }[], _timezone: string): string[] {
  const slots: string[] = [];
  
  for (let hour = 9; hour < 18; hour++) {
    for (const minute of [0, 30]) {
      const slotTime = `${date}T${hour.toString().padStart(2, '0')}:${minute.toString().padStart(2, '0')}:00`;
      const slotDate = new Date(slotTime);
      
      const isBusy = busySlots.some(busy => {
        const busyStart = new Date(busy.start);
        const busyEnd = new Date(busy.end);
        return slotDate >= busyStart && slotDate < busyEnd;
      });
      
      if (!isBusy) {
        slots.push(slotTime);
      }
    }
  }
  
  return slots;
}
