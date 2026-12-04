import "https://deno.land/x/xhr@0.1.0/mod.ts";
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { email, full_name, role } = await req.json();

    if (!email || !full_name || !role) {
      return new Response(
        JSON.stringify({ error: 'Email, nome e papel são obrigatórios' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Validate role
    if (!['manager', 'sales_rep'].includes(role)) {
      return new Response(
        JSON.stringify({ error: 'Papel inválido. Use manager ou sales_rep' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Get user from auth header
    const authHeader = req.headers.get('authorization');
    if (!authHeader) {
      return new Response(
        JSON.stringify({ error: 'Autorização necessária' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    // Client with service role for admin operations
    const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });

    // Client with user's token for RLS
    const supabaseUser = createClient(supabaseUrl, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: {
        headers: { Authorization: authHeader },
      },
    });

    // Get current user ID from token
    const { data: { user: currentUser }, error: userError } = await supabaseUser.auth.getUser();
    if (userError || !currentUser) {
      console.error('Error getting user:', userError);
      return new Response(
        JSON.stringify({ error: 'Usuário não autenticado' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Check if current user is owner (only owners can invite)
    const { data: isOwnerResult } = await supabaseAdmin.rpc('is_owner', { _user_id: currentUser.id });
    if (!isOwnerResult) {
      return new Response(
        JSON.stringify({ error: 'Apenas owners podem convidar membros' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const normalizedEmail = email.trim().toLowerCase();

    // Check if user already exists
    const { data: existingUsers } = await supabaseAdmin.auth.admin.listUsers();
    const existingUser = existingUsers?.users?.find(u => u.email === normalizedEmail);

    if (existingUser) {
      // User already exists - just update/add role
      console.log('User already exists, updating role:', existingUser.id);
      
      const { error: roleError } = await supabaseAdmin
        .from('user_roles')
        .upsert({ user_id: existingUser.id, role }, { onConflict: 'user_id,role' });

      if (roleError) {
        console.error('Error updating role:', roleError);
        throw roleError;
      }

      return new Response(
        JSON.stringify({ 
          success: true, 
          message: 'Usuário já existe. Role atualizada.',
          existing: true 
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Store pending invite
    const { error: inviteError } = await supabaseAdmin
      .from('pending_invites')
      .upsert({
        email: normalizedEmail,
        full_name,
        intended_role: role,
        invited_by: currentUser.id,
      }, { onConflict: 'email' });

    if (inviteError) {
      console.error('Error storing invite:', inviteError);
      throw inviteError;
    }

    // Generate invitation link via Supabase Auth
    const redirectUrl = `${req.headers.get('origin') || Deno.env.get('SITE_URL')}/auth`;
    
    const { data: linkData, error: authInviteError } = await supabaseAdmin.auth.admin.generateLink({
      type: 'invite',
      email: normalizedEmail,
      options: {
        data: {
          full_name,
          invited_role: role,
        },
        redirectTo: redirectUrl,
      },
    });

    if (authInviteError) {
      console.error('Error generating invite link:', authInviteError);
      
      // If user already invited, that's ok
      if (authInviteError.message?.includes('already been registered')) {
        return new Response(
          JSON.stringify({ 
            success: true, 
            message: 'Convite já foi enviado anteriormente para este email.',
            existing: true 
          }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }
      
      throw authInviteError;
    }

    const inviteLink = linkData?.properties?.action_link;
    console.log('Invite link generated for:', normalizedEmail);

    // Also store the link in pending_invites for easy retrieval
    await supabaseAdmin
      .from('pending_invites')
      .update({ invite_link: inviteLink })
      .eq('email', normalizedEmail);

    return new Response(
      JSON.stringify({ 
        success: true, 
        message: `Convite criado para ${normalizedEmail}. Copie o link abaixo e envie para o usuário.`,
        invite_link: inviteLink,
        user_id: linkData?.user?.id
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch (error: unknown) {
    console.error('Error in invite-team-member:', error);
    return new Response(
      JSON.stringify({
        error: typeof error === 'object' && error !== null && 'message' in error && error.message
          ? String(error.message)
          : 'Erro interno',
      }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
