type MeetConnection = {
  organization_id: string
  user_id: string
  credential: string
  automatic: boolean
  ai_notes: boolean
  connected_at: string
  last_attempt: string | null
  last_success: string | null
  failed: boolean
}
type MeetTranscript = import("@/lib/contracts/google-meet").ImportedTranscript & { organization_id: string; user_id: string }

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.17"
  }
  app_private: {
    Tables: {
      meet_connections: {
        Row: MeetConnection
        Insert: MeetConnection
        Update: Partial<MeetConnection>
        Relationships: []
      }
      meet_transcripts: {
        Row: MeetTranscript
        Insert: MeetTranscript
        Update: Partial<MeetTranscript>
        Relationships: []
      }
      manual_action_point_followups: {
        Row: { id: string; action_point_id: string; organization_id: string; asset_version_id: string; slack_team_id: string; slack_user_id: string; title: string; action: string; question: string; status: "preparado" | "enviando" | "enviado" | "respondido" | "falhou" | "incerto"; channel_id: string | null; message_ts: string | null; error_code: string | null; scheduled_slot: string | null; started_by: string | null; created_at: string; updated_at: string }
        Insert: { id: string; action_point_id: string; organization_id: string; asset_version_id: string; slack_team_id: string; slack_user_id: string; title: string; action: string; question: string; status: "preparado" | "enviando" | "enviado" | "respondido" | "falhou" | "incerto"; channel_id?: string | null; message_ts?: string | null; error_code?: string | null; scheduled_slot?: string | null; started_by: string | null; created_at?: string; updated_at?: string }
        Update: { status?: "preparado" | "enviando" | "enviado" | "respondido" | "falhou" | "incerto"; channel_id?: string | null; message_ts?: string | null; error_code?: string | null; updated_at?: string }
        Relationships: []
      }
      manual_action_point_reports: {
        Row: { id: string; followup_id: string; organization_id: string; slack_event_job_id: string; status: "executado_relato" | "parcial" | "nao_executado" | "bloqueado" | "duvida" | "inconclusivo"; summary: string; evidence: string | null; registered_at: string; confirmed_at: string | null; confirmation_job_id: string | null }
        Insert: { followup_id: string; organization_id: string; slack_event_job_id: string; status: "executado_relato" | "parcial" | "nao_executado" | "bloqueado" | "duvida" | "inconclusivo"; summary: string; evidence?: string | null; confirmed_at?: string | null; confirmation_job_id?: string | null }
        Update: { confirmed_at?: string | null; confirmation_job_id?: string | null }
        Relationships: []
      }
      admin_company_action_points: {
        Row: { id: string; organization_id: string; asset_id: string; asset_version_id: string; slack_team_id: string; slack_user_id: string; title: string; deadline: string | null; frequency: "diaria" | "semanal" | "quinzenal" | "mensal" | null; weekdays: number[] | null; send_time: string | null; schedule_starts_on: string | null; reason: string; action: string; continuity: string; created_by: string; updated_by: string; created_at: string; updated_at: string }
        Insert: { id?: string; organization_id: string; asset_id: string; asset_version_id: string; slack_team_id: string; slack_user_id: string; title: string; deadline?: string | null; frequency?: "diaria" | "semanal" | "quinzenal" | "mensal" | null; weekdays?: number[] | null; send_time?: string | null; schedule_starts_on?: string | null; reason: string; action: string; continuity: string; created_by: string; updated_by: string; created_at?: string; updated_at?: string }
        Update: { asset_id?: string; asset_version_id?: string; slack_team_id?: string; slack_user_id?: string; title?: string; deadline?: string | null; frequency?: "diaria" | "semanal" | "quinzenal" | "mensal" | null; weekdays?: number[] | null; send_time?: string | null; schedule_starts_on?: string | null; reason?: string; action?: string; continuity?: string; updated_by?: string; updated_at?: string }
        Relationships: []
      }
      agent_provider_connections: {
        Row: { revision: string; provider: "anthropic" | "openai" | "gemini"; model: string; sealed_key: Json | null; selected: boolean; updated_by: string | null; updated_at: string }
        Insert: { provider: "anthropic" | "openai" | "gemini"; model: string; sealed_key?: Json | null; selected?: boolean; updated_by?: string | null; updated_at?: string }
        Update: { model?: string; sealed_key?: Json | null; selected?: boolean; updated_by?: string | null; updated_at?: string }
        Relationships: []
      }
      slack_identity_challenges: {
        Row: { id: string; organization_id: string; user_id: string; code_hash: string; created_at: string; expires_at: string; revoked_at: string | null; consumed_at: string | null; proof_job_id: string | null; slack_team_id: string | null; slack_user_id: string | null }
        Insert: never
        Update: never
        Relationships: []
      }
      slack_identity_links: {
        Row: { organization_id: string; user_id: string; slack_team_id: string; slack_user_id: string; challenge_id: string; verified_at: string }
        Insert: never
        Update: never
        Relationships: []
      }

      asset_adherence_routine_events: {
        Row: { id: string; sequence: number; organization_id: string; routine_id: string; action: string; reason: string; actor_user_id: string; recorded_at: string }
        Insert: { id: string; organization_id: string; routine_id: string; action: string; reason: string; actor_user_id: string; recorded_at?: string }
        Update: never
        Relationships: []
      }
      asset_adherence_rules: {
        Row: { id: string; routine_id: string; revision: number; organization_id: string; diagnostic_id: string; action_point_id: string; asset_id: string; asset_version_id: string; question_id: string; sector_id: string; assignee_team_id: string; assignee_user_id: string; schedule: Json; expectation: string; created_by: string; created_at: string; title: string | null; success_indicator: string | null; change_reason: string | null; write_payload: Json | null }
        Insert: { id?: string; routine_id: string; revision: number; organization_id: string; diagnostic_id: string; action_point_id: string; asset_id: string; asset_version_id: string; question_id: string; sector_id: string; assignee_team_id: string; assignee_user_id: string; schedule: Json; expectation: string; created_by: string; created_at?: string }
        Update: never
        Relationships: []
      }
      asset_adherence_cycles: {
        Row: { id: string; organization_id: string; rule_id: string; routine_id: string; opportunity_key: string; opens_at: string; due_at: string; created_at: string }
        Insert: { id?: string; organization_id: string; rule_id: string; routine_id: string; opportunity_key: string; opens_at: string; due_at: string; created_at?: string }
        Update: never
        Relationships: []
      }
      asset_adherence_facts: {
        Row: { id: string; sequence: number; organization_id: string; cycle_id: string; actor_user_id: string | null; payload: Json; recorded_at: string; origin: "manual" | "slack"; slack_team_id: string | null; slack_user_id: string | null; slack_event_job_id: string | null }
        Insert: { id: string; organization_id: string; cycle_id: string; actor_user_id: string | null; payload: Json; recorded_at?: string; origin?: "manual" | "slack"; slack_team_id?: string | null; slack_user_id?: string | null; slack_event_job_id?: string | null }
        Update: never
        Relationships: []
      }
      organization_specialist_assignments: {
        Row: { organization_id: string; specialist_id: string | null; updated_by: string; updated_at: string }
        Insert: { organization_id: string; specialist_id?: string | null; updated_by: string; updated_at?: string }
        Update: { specialist_id?: string | null; updated_by?: string; updated_at?: string }
        Relationships: []
      }
      organization_sector_slack_leaders: {
        Row: { id: string; organization_id: string; sector_id: string; slack_team_id: string; slack_user_id: string; position_override: string | null; created_by: string | null; created_at: string }
        Insert: { id?: string; organization_id: string; sector_id: string; slack_team_id: string; slack_user_id: string; position_override?: string | null; created_by?: string | null; created_at?: string }
        Update: { position_override?: string | null }
        Relationships: []
      }
      diagnostic_slack_leader_assignments: {
        Row: { organization_id: string; diagnostic_sector_scope_id: string; slack_leader_id: string }
        Insert: { organization_id: string; diagnostic_sector_scope_id: string; slack_leader_id: string }
        Update: { slack_leader_id?: string }
        Relationships: []
      }
      client_onboarding_completions: {
        Row: { organization_id: string; completed_by: string | null; completed_at: string }
        Insert: { organization_id: string; completed_by?: string | null; completed_at?: string }
        Update: { organization_id?: string; completed_by?: string | null; completed_at?: string }
        Relationships: []
      }
      slack_delivery_jobs: {
        Row: { id: string; event_id: string; organization_id: string; team_id: string; question: Json; status: string; attempts: number; retryable: boolean; available_at: string; lease_id: string | null; lease_until: string | null; reply: Json | null; send_started_at: string | null; delivered_ts: string | null; error_code: string | null; received_at: string; updated_at: string }
        Insert: never
        Update: never
        Relationships: []
      }
      slack_event_receipts: {
        Row: {
          event_id: string
          received_at: string
          team_id: string | null
        }
        Insert: {
          event_id: string
          received_at?: string
          team_id?: string | null
        }
        Update: {
          event_id?: string
          received_at?: string
          team_id?: string | null
        }
        Relationships: []
      }
      slack_installations: {
        Row: {
          bot_token: string
          bot_user_id: string | null
          installed_at: string
          installed_by_user_id: string | null
          organization_id: string
          revoked_at: string | null
          scope: string | null
          team_id: string
          team_name: string | null
          updated_at: string
        }
        Insert: {
          bot_token: string
          bot_user_id?: string | null
          installed_at?: string
          installed_by_user_id?: string | null
          organization_id: string
          revoked_at?: string | null
          scope?: string | null
          team_id: string
          team_name?: string | null
          updated_at?: string
        }
        Update: {
          bot_token?: string
          bot_user_id?: string | null
          installed_at?: string
          installed_by_user_id?: string | null
          organization_id?: string
          revoked_at?: string | null
          scope?: string | null
          team_id?: string
          team_name?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      acquisition_oauth_intents: {
        Row: {
          campaign_id: string
          created_at: string
          expires_at: string
          id: string
          token_hash: string
          used_at: string | null
        }
        Insert: {
          campaign_id: string
          created_at?: string
          expires_at: string
          id?: string
          token_hash: string
          used_at?: string | null
        }
        Update: {
          campaign_id?: string
          created_at?: string
          expires_at?: string
          id?: string
          token_hash?: string
          used_at?: string | null
        }
        Relationships: []
      }
      leadership_invitations: {
        Row: {
          accepted_at: string | null
          access_role: Database["public"]["Enums"]["auth_role"]
          created_at: string
          created_by: string | null
          delivery_error: string | null
          delivery_status: Database["app_private"]["Enums"]["email_delivery_status"]
          expires_at: string
          id: string
          last_sent_at: string | null
          organization_id: string
          person_id: string
          provider_message_id: string | null
          sector_id: string
          status: Database["app_private"]["Enums"]["leadership_invitation_status"]
          token_hash: string
          updated_at: string
        }
        Insert: {
          accepted_at?: string | null
          access_role?: Database["public"]["Enums"]["auth_role"]
          created_at?: string
          created_by?: string | null
          delivery_error?: string | null
          delivery_status?: Database["app_private"]["Enums"]["email_delivery_status"]
          expires_at: string
          id?: string
          last_sent_at?: string | null
          organization_id: string
          person_id: string
          provider_message_id?: string | null
          sector_id: string
          status?: Database["app_private"]["Enums"]["leadership_invitation_status"]
          token_hash: string
          updated_at?: string
        }
        Update: {
          accepted_at?: string | null
          access_role?: Database["public"]["Enums"]["auth_role"]
          created_at?: string
          created_by?: string | null
          delivery_error?: string | null
          delivery_status?: Database["app_private"]["Enums"]["email_delivery_status"]
          expires_at?: string
          id?: string
          last_sent_at?: string | null
          organization_id?: string
          person_id?: string
          provider_message_id?: string | null
          sector_id?: string
          status?: Database["app_private"]["Enums"]["leadership_invitation_status"]
          token_hash?: string
          updated_at?: string
        }
        Relationships: []
      }
      user_password_credentials: {
        Row: {
          created_at: string
          password_hash: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          password_hash: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          password_hash?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      reserve_manual_followup: {
        Args: {
          p_id: string; p_org: string; p_actor: string | null; p_point: string;
          p_updated_at: string; p_previous: string | null; p_slot: string | null; p_question: string;
        };
        Returns: string;
      };
      admin_ai_catalog: {
        Args: { p_actor: string; p_input: Json | null }
        Returns: Json
      }
      change_agent_connection: {
        Args: { p_actor: string; p_provider: string; p_versions: Json; p_model: string | null; p_sealed_key: Json | null; p_select: boolean; p_remove: boolean }
        Returns: undefined
      }
      save_agent_provider_connection: {
        Args: { p_actor_user_id: string; p_provider: string; p_model: string; p_sealed_key: Json | null; p_select: boolean }
        Returns: undefined
      }
      delete_admin_companies: {
        Args: { p_actor_user_id: string; p_organization_ids: string[]; p_confirmation: string }
        Returns: Json
      }
      open_routine_event_contact: { Args: { p_organization_id: string; p_actor_user_id: string; p_input: Json }; Returns: Json }
      save_routine_contact_policy: { Args: { p_organization_id: string; p_actor_user_id: string; p_input: Json }; Returns: number }
      get_routine_contact_policy: { Args: { p_organization_id: string; p_actor_user_id: string }; Returns: Json }
      get_routine_contact_schedule: { Args: Record<string, never>; Returns: Json }
      enqueue_routine_contact: { Args: { p_organization_id: string; p_policy_id: string; p_rule_id: string; p_opportunity_key: string; p_opens_at: string; p_due_at: string }; Returns: string | null }
      get_routine_contact_context: { Args: { p_job_id: string; p_lease_id: string; p_reserve?: boolean }; Returns: Json }
      defer_slack_delivery: { Args: { p_id: string; p_lease_id: string; p_available_at: string }; Returns: undefined }
      touch_routine_contact_schedule: { Args: { p_rule_id: string; p_error: boolean }; Returns: undefined }

      start_slack_identity: { Args: { p_organization_id: string; p_user_id: string; p_code_hash: string }; Returns: string }
      complete_slack_identity: { Args: { p_job_id: string; p_lease_id: string }; Returns: boolean }
      get_routine_reply_contexts: { Args: { p_job_id: string; p_lease_id: string; p_cycle_id?: string }; Returns: Json }
      propose_routine_reply: { Args: { p_job_id: string; p_lease_id: string; p_cycle_id: string; p_actor_name: string; p_operation: Json }; Returns: Json }
      resolve_routine_reply: { Args: { p_job_id: string; p_lease_id: string; p_proposal_id: string; p_confirm: boolean }; Returns: Json }
      get_customer_routine_records: { Args: { p_organization_id: string; p_actor_user_id: string; p_diagnostic_id: string; p_before_at?: string; p_before_id?: string }; Returns: Json }
      get_admin_routine_cycles: { Args: { p_organization_id: string; p_actor_user_id: string; p_before_at?: string; p_before_id?: string }; Returns: Json }
      capture_routine_result_baseline: { Args: { p_organization_id: string; p_actor_user_id: string; p_rule_id: string }; Returns: string }
      get_routine_result_baselines: { Args: { p_organization_id: string; p_actor_user_id: string }; Returns: Json }
      save_agent_gap_review: { Args: { p_organization_id: string; p_actor_user_id: string; p_input: Json }; Returns: string }
      get_agent_operations: { Args: { p_organization_id: string; p_actor_user_id: string; p_audit_ids?: string[] }; Returns: Json }
      save_routine_supervision: { Args: { p_organization_id: string; p_actor_user_id: string; p_input: Json }; Returns: string }
      enqueue_routine_reminders: { Args: Record<string, never>; Returns: Json }
      get_user_session_version: { Args: { p_user_id: string }; Returns: string }
      work_files: { Args: { p_org: string; p_actor: string; p_item: string; p_input: Json }; Returns: Json }
      work_conversation: { Args: { p_org: string; p_actor: string; p_item: string; p_input: Json }; Returns: Json }
      work_collaboration: { Args: { p_org: string; p_actor: string; p_item: string; p_input: Json }; Returns: Json }
      read_work_items: { Args: { p_org: string; p_actor: string; p_pipeline: string; p_item: string | null }; Returns: Json }
      write_work_items: { Args: { p_org: string; p_actor: string; p_commands: Json }; Returns: Json }
      write_editing_items: { Args: { p_org: string; p_actor: string; p_commands: Json }; Returns: Json }
      read_work_pipelines: { Args: { p_org: string; p_actor: string; p_ids: string[] | null }; Returns: Json }
      read_work_cover: { Args: { p_org: string; p_actor: string; p_pipeline: string; p_version: number }; Returns: string }
      read_editing_workspace: { Args: { p_org: string; p_actor: string; p_ids: string[] | null; p_items: boolean }; Returns: Json }
      process_workspace: { Args: { p_org: string; p_actor: string; p_input: Json }; Returns: Json }
      editorial_generation: { Args: { p_actor: string; p_input: Json }; Returns: Json }
      method_catalog: { Args: { p_actor: string; p_input: Json }; Returns: Json }
      save_work_naming: { Args: { p_org: string; p_actor: string; p_input: Json }; Returns: number }
      write_work_pipeline: { Args: { p_org: string; p_actor: string; p_input: Json }; Returns: string }
      configure_work_pipeline: { Args: { p_org: string; p_actor: string; p_input: Json }; Returns: string }
      get_user_access_snapshot: { Args: { p_user_id: string }; Returns: Json }
      start_customer_password_reset: { Args: { p_id: string; p_email: string; p_token_hash: string; p_sealed_token: Json }; Returns: string | null }
      claim_password_reset_delivery: { Args: { p_id?: string }; Returns: Json }
      finish_password_reset_delivery: { Args: { p_id: string; p_lease_id: string; p_message_id: string | null; p_retryable?: boolean; p_retry_after?: number }; Returns: undefined }
      get_customer_password_context: { Args: { p_user_id: string }; Returns: Json }
      get_customer_password_reset_context: { Args: { p_token_hash: string }; Returns: Json }
      start_customer_password_change: { Args: { p_user_id: string }; Returns: boolean }
      change_customer_password: { Args: { p_user_id: string; p_expected_hash: string; p_new_hash: string }; Returns: undefined }
      complete_customer_password_reset: { Args: { p_token_hash: string; p_expected_hash: string; p_new_hash: string }; Returns: boolean }
      save_acquisition_campaign: { Args: { p_actor: string; p_create: boolean; p_input: Json }; Returns: Json }
      complete_acquisition_account: { Args: { p_user_id: string | null; p_input: Json }; Returns: Json }
      unlink_slack_identity: { Args: { p_organization_id: string; p_user_id: string }; Returns: undefined }
      get_verified_slack_identities: { Args: { p_organization_id: string }; Returns: Json }

      enqueue_slack_delivery: { Args: { p_event_id: string; p_team_id: string; p_question: Json }; Returns: string | null }
      read_work_workspace: { Args: { p_org: string; p_actor:string; p_ids:string[] | null }; Returns:Json }
      work_portfolio: { Args: { p_org: string; p_actor: string; p_input: Json }; Returns: Json }
      memory_search: { Args: { p_org: string; p_actor: string; p_query: string; p_page: number }; Returns: Json }
      meet_sync_guard: { Args: { p_org: string; p_actor: string; p_connected_at: string; p_action: "check" | "save" | "finish"; p_item: Json }; Returns: boolean }
      evolution_guides: { Args: { p_org: string; p_actor: string }; Returns: Json }
      evolution_workspace: { Args: { p_org: string; p_actor: string; p_input: Json }; Returns: Json }
      company_evolution: { Args: { p_org: string; p_actor: string; p_input: Json }; Returns: Json }
      work_overview: { Args: { p_org: string; p_actor: string; p_input: Json }; Returns: Json }
      agent_profiles: { Args: { p_org: string; p_actor: string; p_input: Json }; Returns: Json }
      initiative_projects: { Args: { p_org: string; p_actor: string; p_input: Json }; Returns: Json }
      work_squads_board: { Args: { p_org: string; p_actor: string; p_input: Json }; Returns: Json }
      monthly_costs: { Args: { p_org: string; p_actor: string; p_input: Json }; Returns: Json }
      management_digest: { Args: { p_org: string; p_actor: string; p_input: Json }; Returns: Json }
      digest_release: { Args: { p_org: string; p_actor: string; p_input: Json }; Returns: Json }
      project_pilot: { Args: { p_org: string; p_actor: string; p_input: Json }; Returns: Json }
      project_readiness: { Args: { p_org: string; p_actor: string }; Returns: Json }
      project_worker_seen: { Args: { p_worker: string }; Returns: undefined }
      project_execution: { Args: { p_org: string; p_actor: string; p_request: string; p_input: Json }; Returns: Json }
      project_work: { Args: { p_org: string; p_actor: string; p_input: Json }; Returns: Json }
      project_intent: { Args: { p_org: string; p_actor: string; p_request: string; p_input: Json }; Returns: Json }
      project_guidance: { Args: { p_org: string; p_actor: string; p_input: Json }; Returns: Json }
      project_conversation: { Args: { p_org: string; p_actor: string; p_input: Json }; Returns: Json }
      project_monitor: { Args: { p_org: string; p_actor: string; p_input: Json }; Returns: Json }
      project_recovery: { Args: { p_org: string; p_actor: string; p_input: Json }; Returns: Json }
      project_correction: { Args: { p_org: string; p_actor: string; p_input: Json }; Returns: Json }
      project_support: { Args: { p_org: string | null; p_actor: string; p_input: Json }; Returns: Json }
      project_quality: { Args: { p_org: string; p_actor: string; p_input: Json }; Returns: Json }
      project_activity: { Args: { p_org: string; p_actor: string; p_input: Json }; Returns: Json }
      project_handoff: { Args: { p_org: string; p_actor: string; p_input: Json }; Returns: Json }
      project_capacity: { Args: { p_org: string; p_actor: string | null; p_input: Json }; Returns: Json }
      project_mediation: { Args: { p_org: string; p_actor: null; p_input: Json }; Returns: Json }
      project_absence: { Args: { p_org: string; p_actor: null; p_input: Json }; Returns: Json }
      project_process: { Args: { p_org: string; p_actor: string | null; p_input: Json }; Returns: Json }
      project_deadlines: { Args: { p_org: string; p_actor: string; p_input: Json }; Returns: Json }
      project_workday: { Args: { p_org: string | null; p_actor: string | null; p_input: Json }; Returns: Json }
      project_copy_review: { Args: { p_org: string; p_actor: string; p_input: Json }; Returns: Json }
      project_slack_progress: { Args: { p_org: string; p_actor: string | null; p_input: Json }; Returns: Json }
      project_slack_channel: { Args: { p_org: string; p_actor: string; p_input: Json }; Returns: Json }
      project_decision_alert: { Args: { p_org: string; p_actor: string; p_input: Json }; Returns: Json }
      project_delegation: { Args: { p_org: string; p_actor: string; p_input: Json }; Returns: Json }
      project_decisions: { Args: { p_org: string; p_actor: string; p_input: Json }; Returns: Json }
      project_reports: { Args: { p_org: string; p_actor: string; p_input: Json }; Returns: Json }
      project_bell: { Args: { p_org: string; p_actor: string; p_input: Json }; Returns: Json }
      schedule_project_notices: { Args: Record<PropertyKey, never>; Returns: number }
      schedule_project_reports: { Args: Record<PropertyKey, never>; Returns: number }
      project_notice_dispatch: { Args: { p_input: Json }; Returns: Json }
      project_team: { Args: { p_org: string; p_actor: string; p_input: Json }; Returns: Json }
      project_preferences: { Args: { p_org: string; p_actor: string; p_input: Json }; Returns: Json }
      project_today: { Args: { p_org: string; p_actor: string; p_input: Json }; Returns: Json }
      project_order: { Args: { p_org: string; p_actor: string | null; p_input: Json }; Returns: Json }
      project_batches: { Args: { p_org: string; p_actor: string; p_input: Json }; Returns: Json }
      project_distribution: { Args: { p_org: string; p_actor: string; p_input: Json }; Returns: Json }
      apply_project_assignment: { Args: { p_org: string; p_actor: string; p_input: Json }; Returns: Json }
      project_settings: { Args: { p_org: string; p_actor: string; p_input: Json }; Returns: Json }
      schedule_projects: { Args: Record<string, never>; Returns: number }
      project_contact_context: { Args: { p_job: string; p_lease: string; p_reserve: boolean }; Returns: Json }
      project_reply: { Args: { p_job: string; p_lease: string; p_active: boolean }; Returns: string | null }
      claim_slack_delivery: { Args: { p_job_id?: string | null }; Returns: Json }
      transition_slack_delivery: { Args: { p_id: string; p_lease_id: string; p_operation: string; p_value?: Json }; Returns: undefined }
      retry_slack_delivery: { Args: { p_id: string; p_organization_id: string; p_actor_user_id: string; p_expected_updated_at: string }; Returns: undefined }

      get_customer_adherence_agreements: { Args: { p_organization_id: string; p_actor_user_id: string; p_diagnostic_id: string }; Returns: Json }
      get_admin_adherence_workspace: { Args: { p_organization_id: string; p_actor_user_id: string }; Returns: Json }
      save_admin_adherence_routine: { Args: { p_organization_id: string; p_actor_user_id: string; p_id: string; p_routine_id: string; p_expected_rule_id: string | null; p_expected_assignment_at: string | null; p_input: Json }; Returns: string }
      transfer_admin_action_routines: { Args: { p_organization_id: string; p_actor_user_id: string; p_id: string; p_input: Json }; Returns: Json }
      transition_asset_adherence_routine: {
        Args: { p_organization_id: string; p_routine_id: string; p_actor_user_id: string; p_id: string; p_expected_event_id: string | null; p_action: string; p_reason: string }
        Returns: Json
      }
      record_asset_adherence_fact: {
        Args: { p_organization_id: string; p_cycle_id: string; p_actor_user_id: string; p_id: string; p_payload: Json }
        Returns: Json
      }
      save_admin_management_asset: {
        Args: { p_actor_user_id: string; p_asset_id: string; p_input: Json }
        Returns: undefined
      }
      assign_organization_specialist: {
        Args: { p_organization_id: string; p_actor_user_id: string; p_specialist_id: string | null; p_expected_updated_at: string | null }
        Returns: Json
      }
      get_organization_operations: {
        Args: { p_organization_id: string; p_actor_user_id: string }
        Returns: Json
      }
      submit_anonymous_likert_response: {
        Args: { p_token: string; p_submission_id: string; p_answers: Json }
        Returns: Json
      }
      save_action_point_update: {
        Args: { p_diagnostic_id: string; p_organization_id: string; p_action_point_id: string; p_actor_user_id: string; p_author_name: string; p_expected_updated_at: string | null; p_plan: Json }
        Returns: undefined
      }
      get_admin_delivery_draft: {
        Args: { p_diagnostic_id: string }
        Returns: Json
      }
      save_admin_delivery_revision: {
        Args: { p_diagnostic_id: string; p_actor_user_id: string; p_input: Json }
        Returns: Json
      }
      create_slack_sector_leader: {
        Args: { p_organization_id: string; p_created_by: string; p_sector_name: string; p_slack_team_id: string; p_slack_user_id: string; p_position_override: string | null }
        Returns: Json
      }
      accept_leadership_invitation: {
        Args: { p_token_hash: string; p_user_id: string }
        Returns: Json
      }
      activate_diagnostic_with_links: {
        Args: {
          p_activated_at: string
          p_actor_user_id: string
          p_diagnostic_id: string
        }
        Returns: {
          diagnostic_id: string
          group_id: Database["public"]["Enums"]["respondent_group"]
          sector_id: string
          token: string
        }[]
      }
      can_access_diagnostic: {
        Args: { target_diagnostic_id: string }
        Returns: boolean
      }
      can_manage_diagnostic: {
        Args: { target_diagnostic_id: string }
        Returns: boolean
      }
      can_view_diagnostic: {
        Args: { target_diagnostic_id: string }
        Returns: boolean
      }
      create_leadership_invitation: {
        Args: {
          p_access_role: Database["public"]["Enums"]["auth_role"]
          p_created_by: string
          p_expires_at: string
          p_leader_email: string
          p_organization_id: string
          p_position: string
          p_sector_name: string
          p_token_hash: string
        }
        Returns: Json
      }
      is_company_owner: {
        Args: { target_organization_id: string }
        Returns: boolean
      }
      is_org_member: {
        Args: { target_organization_id: string }
        Returns: boolean
      }
      is_superadmin: { Args: never; Returns: boolean }
      publish_management_asset_version: {
        Args: {
          p_actor_user_id: string
          p_chunks: Json
          p_published_at?: string
          p_version_id: string
        }
        Returns: Json
      }
      folder_file_ids: {
        Args: { p_org: string; p_folder: string }
        Returns: string[]
      }
      management_asset_category_document_count: {
        Args: { p_organization_id: string; p_actor_user_id: string; p_key: string }
        Returns: number
      }
      delete_management_asset_category: {
        Args: { p_organization_id: string; p_actor_user_id: string; p_key: string; p_expected_title: string; p_destination_key: string | null; p_new_title: string | null }
        Returns: Json
      }
      save_asset_navigation_preferences: {
        Args: { p_organization_id: string; p_actor_user_id: string; p_preferences: Json }
        Returns: Json
      }
      save_management_asset_category: {
        Args: { p_organization_id: string; p_actor_user_id: string; p_key: string | null; p_title: string; p_previous_title: string | null }
        Returns: Json
      }
      admin_create_customer_document_category: {
        Args: { p_organization_id: string; p_actor_user_id: string; p_title: string }
        Returns: Json
      }
      update_customer_assets_metadata: {
        Args: { p_actor_user_id: string; p_asset_ids: string[]; p_changes: Json }
        Returns: Json
      }
      update_customer_management_asset: {
        Args: {
          p_actor_user_id: string
          p_asset_id: string
          p_expected_version_id: string
          p_title: string
          p_summary: string
          p_content: Json
          p_chunks: Json
        }
        Returns: Json
      }
      sync_diagnostic_leaders: {
        Args: {
          p_actor_user_id: string
          p_diagnostic_id: string
          p_person_ids: string[]
        }
        Returns: undefined
      }
    }
    Enums: {
      email_delivery_status: "pendente" | "enviado" | "falhou"
      leadership_invitation_status:
        | "pendente"
        | "aceito"
        | "expirado"
        | "revogado"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  next_auth: {
    Tables: {
      accounts: {
        Row: {
          access_token: string | null
          expires_at: number | null
          id: string
          id_token: string | null
          oauth_token: string | null
          oauth_token_secret: string | null
          provider: string
          providerAccountId: string
          refresh_token: string | null
          scope: string | null
          session_state: string | null
          token_type: string | null
          type: string
          userId: string | null
        }
        Insert: {
          access_token?: string | null
          expires_at?: number | null
          id?: string
          id_token?: string | null
          oauth_token?: string | null
          oauth_token_secret?: string | null
          provider: string
          providerAccountId: string
          refresh_token?: string | null
          scope?: string | null
          session_state?: string | null
          token_type?: string | null
          type: string
          userId?: string | null
        }
        Update: {
          access_token?: string | null
          expires_at?: number | null
          id?: string
          id_token?: string | null
          oauth_token?: string | null
          oauth_token_secret?: string | null
          provider?: string
          providerAccountId?: string
          refresh_token?: string | null
          scope?: string | null
          session_state?: string | null
          token_type?: string | null
          type?: string
          userId?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "accounts_userId_fkey"
            columns: ["userId"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      sessions: {
        Row: {
          expires: string
          id: string
          sessionToken: string
          userId: string | null
        }
        Insert: {
          expires: string
          id?: string
          sessionToken: string
          userId?: string | null
        }
        Update: {
          expires?: string
          id?: string
          sessionToken?: string
          userId?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sessions_userId_fkey"
            columns: ["userId"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      users: {
        Row: {
          email: string | null
          emailVerified: string | null
          id: string
          image: string | null
          name: string | null
        }
        Insert: {
          email?: string | null
          emailVerified?: string | null
          id?: string
          image?: string | null
          name?: string | null
        }
        Update: {
          email?: string | null
          emailVerified?: string | null
          id?: string
          image?: string | null
          name?: string | null
        }
        Relationships: []
      }
      verification_tokens: {
        Row: {
          expires: string
          identifier: string | null
          token: string
        }
        Insert: {
          expires: string
          identifier?: string | null
          token: string
        }
        Update: {
          expires?: string
          identifier?: string | null
          token?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      uid: { Args: never; Returns: string }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      customer_documents: {
        Row: { id: string; organization_id: string; kind: "asset" | "report"; category_key: string | null; title: string; file_name: string; storage_path: string; mime_type: string; byte_size: number; created_by: string | null; published_at: string }
        Insert: { id?: string; organization_id: string; kind: "asset" | "report"; category_key?: string | null; title: string; file_name: string; storage_path: string; mime_type: string; byte_size: number; created_by?: string | null; published_at?: string }
        Update: never
        Relationships: []
      }
      organization_asset_navigation: {
        Row: { organization_id: string; preferences: Json; updated_by: string | null; updated_at: string }
        Insert: { organization_id: string; preferences?: Json; updated_by?: string | null; updated_at?: string }
        Update: { preferences?: Json; updated_by?: string | null; updated_at?: string }
        Relationships: []
      }

      account_profiles: {
        Row: { user_id: string; name: string; avatar_url: string | null; updated_at: string }
        Insert: { user_id: string; name: string; avatar_url: string | null; updated_at?: string }
        Update: { name?: string; avatar_url?: string | null; updated_at?: string }
        Relationships: []
      }
      specialists: {
        Row: { id: string; name: string; avatar_url: string | null; email: string; title: string; location: string; status: string; archived: boolean; deleted: boolean; created_at: string }
        Insert: { id: string; name: string; avatar_url?: string | null; email: string; title: string; location: string; status?: string; archived?: boolean; deleted?: boolean; created_at?: string }
        Update: { name?: string; avatar_url?: string | null; email?: string; title?: string; location?: string; status?: string; archived?: boolean; deleted?: boolean }
        Relationships: []
      }

      acquisition_campaign_fields: {
        Row: {
          campaign_id: string
          id: string
          label: string
          options: Json | null
          order_index: number
          placeholder: string | null
          required: boolean
          type: Database["public"]["Enums"]["acquisition_form_field_type"]
        }
        Insert: {
          campaign_id: string
          id: string
          label: string
          options?: Json | null
          order_index: number
          placeholder?: string | null
          required?: boolean
          type: Database["public"]["Enums"]["acquisition_form_field_type"]
        }
        Update: {
          campaign_id?: string
          id?: string
          label?: string
          options?: Json | null
          order_index?: number
          placeholder?: string | null
          required?: boolean
          type?: Database["public"]["Enums"]["acquisition_form_field_type"]
        }
        Relationships: [
          {
            foreignKeyName: "acquisition_campaign_fields_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "acquisition_campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      acquisition_campaigns: {
        Row: {
          created_at: string
          id: string
          module_id: string
          name: string
          public_path: string
          source: string
          status: Database["public"]["Enums"]["acquisition_campaign_status"]
          token: string
          updated_at: string
          visits: number
        }
        Insert: {
          created_at?: string
          id: string
          module_id: string
          name: string
          public_path: string
          source: string
          status?: Database["public"]["Enums"]["acquisition_campaign_status"]
          token: string
          updated_at?: string
          visits?: number
        }
        Update: {
          created_at?: string
          id?: string
          module_id?: string
          name?: string
          public_path?: string
          source?: string
          status?: Database["public"]["Enums"]["acquisition_campaign_status"]
          token?: string
          updated_at?: string
          visits?: number
        }
        Relationships: []
      }
      acquisition_leads: {
        Row: {
          account_provider:
            | Database["public"]["Enums"]["acquisition_account_provider"]
            | null
          campaign_id: string
          company_name: string
          company_size: string | null
          created_at: string
          email: string
          field_values: Json
          id: string
          module_id: string
          name: string
          normalized_email: string | null
          objective: string | null
          organization_id: string | null
          phone: string | null
          role: string | null
          status: Database["public"]["Enums"]["acquisition_lead_status"]
          updated_at: string
          user_id: string | null
        }
        Insert: {
          account_provider?:
            | Database["public"]["Enums"]["acquisition_account_provider"]
            | null
          campaign_id: string
          company_name: string
          company_size?: string | null
          created_at?: string
          email: string
          field_values?: Json
          id?: string
          module_id: string
          name: string
          normalized_email?: string | null
          objective?: string | null
          organization_id?: string | null
          phone?: string | null
          role?: string | null
          status?: Database["public"]["Enums"]["acquisition_lead_status"]
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          account_provider?:
            | Database["public"]["Enums"]["acquisition_account_provider"]
            | null
          campaign_id?: string
          company_name?: string
          company_size?: string | null
          created_at?: string
          email?: string
          field_values?: Json
          id?: string
          module_id?: string
          name?: string
          normalized_email?: string | null
          objective?: string | null
          organization_id?: string | null
          phone?: string | null
          role?: string | null
          status?: Database["public"]["Enums"]["acquisition_lead_status"]
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "acquisition_leads_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "acquisition_campaigns"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "acquisition_leads_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      asset_answer_feedback: {
        Row: {
          comment: string | null
          created_at: string
          external_user_id: string | null
          id: string
          organization_id: string
          question_audit_id: string
          user_id: string | null
          value: Database["public"]["Enums"]["asset_answer_feedback_value"]
        }
        Insert: {
          comment?: string | null
          created_at?: string
          external_user_id?: string | null
          id?: string
          organization_id: string
          question_audit_id: string
          user_id?: string | null
          value: Database["public"]["Enums"]["asset_answer_feedback_value"]
        }
        Update: {
          comment?: string | null
          created_at?: string
          external_user_id?: string | null
          id?: string
          organization_id?: string
          question_audit_id?: string
          user_id?: string | null
          value?: Database["public"]["Enums"]["asset_answer_feedback_value"]
        }
        Relationships: []
      }
      asset_question_audits: {
        Row: {
          answer: string
          answer_status: Database["public"]["Enums"]["asset_question_status"]
          channel: string
          citations: Json
          confidence: string
          created_at: string
          external_user_id: string | null
          id: string
          latency_ms: number | null
          model: string | null
          organization_id: string
          provider: string | null
          question: string
          source_version_ids: string[]
          user_id: string | null
        }
        Insert: {
          answer: string
          answer_status: Database["public"]["Enums"]["asset_question_status"]
          channel?: string
          citations?: Json
          confidence: string
          created_at?: string
          external_user_id?: string | null
          id?: string
          latency_ms?: number | null
          model?: string | null
          organization_id: string
          provider?: string | null
          question: string
          source_version_ids?: string[]
          user_id?: string | null
        }
        Update: {
          answer?: string
          answer_status?: Database["public"]["Enums"]["asset_question_status"]
          channel?: string
          citations?: Json
          confidence?: string
          created_at?: string
          external_user_id?: string | null
          id?: string
          latency_ms?: number | null
          model?: string | null
          organization_id?: string
          provider?: string | null
          question?: string
          source_version_ids?: string[]
          user_id?: string | null
        }
        Relationships: []
      }
      action_point_assignments: {
        Row: {
          action_point_id: string
          assignee_avatar_url: string | null
          assignee_name: string
          assignee_slack_user_id: string
          assignee_team_id: string
          cadence: string
          created_at: string
          diagnostic_id: string
          due_on: string | null
          organization_id: string
          progress: number
          stage: string
          starts_on: string | null
          updated_at: string
        }
        Insert: {
          action_point_id: string
          assignee_avatar_url?: string | null
          assignee_name: string
          assignee_slack_user_id: string
          assignee_team_id: string
          cadence?: string
          created_at?: string
          diagnostic_id: string
          due_on?: string | null
          organization_id: string
          progress?: number
          stage?: string
          starts_on?: string | null
          updated_at?: string
        }
        Update: {
          action_point_id?: string
          assignee_avatar_url?: string | null
          assignee_name?: string
          assignee_slack_user_id?: string
          assignee_team_id?: string
          cadence?: string
          created_at?: string
          diagnostic_id?: string
          due_on?: string | null
          organization_id?: string
          progress?: number
          stage?: string
          starts_on?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "action_point_assignments_diagnostic_id_fkey"
            columns: ["diagnostic_id"]
            isOneToOne: false
            referencedRelation: "diagnostics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "action_point_assignments_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      action_point_events: {
        Row: {
          action_point_id: string
          author_name: string
          body: string
          created_at: string
          detail: string | null
          diagnostic_id: string
          id: string
          kind: string
          organization_id: string
        }
        Insert: {
          action_point_id: string
          author_name: string
          body: string
          created_at?: string
          detail?: string | null
          diagnostic_id: string
          id?: string
          kind: string
          organization_id: string
        }
        Update: {
          action_point_id?: string
          author_name?: string
          body?: string
          created_at?: string
          detail?: string | null
          diagnostic_id?: string
          id?: string
          kind?: string
          organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "action_point_events_diagnostic_id_fkey"
            columns: ["diagnostic_id"]
            isOneToOne: false
            referencedRelation: "diagnostics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "action_point_events_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_deliveries: {
        Row: {
          created_at: string
          diagnostic_id: string
          dimension_readings: Json
          organization_id: string
          published_at: string | null
          published_by_user_id: string | null
          report_content: Json
          selected_action_point_ids: string[]
          specialist_id: string | null
          status: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          diagnostic_id: string
          dimension_readings?: Json
          organization_id: string
          published_at?: string | null
          published_by_user_id?: string | null
          report_content?: Json
          selected_action_point_ids?: string[]
          specialist_id?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          diagnostic_id?: string
          dimension_readings?: Json
          organization_id?: string
          published_at?: string | null
          published_by_user_id?: string | null
          report_content?: Json
          selected_action_point_ids?: string[]
          specialist_id?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "admin_deliveries_diagnostic_id_fkey"
            columns: ["diagnostic_id"]
            isOneToOne: true
            referencedRelation: "diagnostics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_deliveries_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_deliveries_published_by_user_id_fkey"
            columns: ["published_by_user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      diagnostic_leader_assignments: {
        Row: {
          assigned_by_user_id: string | null
          created_at: string
          diagnostic_sector_scope_id: string
          id: string
          organization_id: string
          person_id: string
        }
        Insert: {
          assigned_by_user_id?: string | null
          created_at?: string
          diagnostic_sector_scope_id: string
          id?: string
          organization_id: string
          person_id: string
        }
        Update: {
          assigned_by_user_id?: string | null
          created_at?: string
          diagnostic_sector_scope_id?: string
          id?: string
          organization_id?: string
          person_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "diagnostic_leader_assignments_diagnostic_sector_scope_id_fkey"
            columns: ["diagnostic_sector_scope_id"]
            isOneToOne: false
            referencedRelation: "diagnostic_sector_scopes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "diagnostic_leader_assignments_diagnostic_sector_scope_id_o_fkey"
            columns: ["diagnostic_sector_scope_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "diagnostic_sector_scopes"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "diagnostic_leader_assignments_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "diagnostic_leader_assignments_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "organization_people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "diagnostic_leader_assignments_person_id_organization_id_fkey"
            columns: ["person_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "organization_people"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      diagnostic_sector_scopes: {
        Row: {
          created_at: string
          diagnostic_id: string
          id: string
          organization_id: string
          sector_id: string
        }
        Insert: {
          created_at?: string
          diagnostic_id: string
          id?: string
          organization_id: string
          sector_id: string
        }
        Update: {
          created_at?: string
          diagnostic_id?: string
          id?: string
          organization_id?: string
          sector_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "diagnostic_sector_scopes_diagnostic_id_fkey"
            columns: ["diagnostic_id"]
            isOneToOne: false
            referencedRelation: "diagnostics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "diagnostic_sector_scopes_diagnostic_id_organization_id_fkey"
            columns: ["diagnostic_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "diagnostics"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "diagnostic_sector_scopes_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "diagnostic_sector_scopes_sector_id_fkey"
            columns: ["sector_id"]
            isOneToOne: false
            referencedRelation: "organization_sectors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "diagnostic_sector_scopes_sector_id_organization_id_fkey"
            columns: ["sector_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "organization_sectors"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      diagnostic_share_links: {
        Row: {
          created_at: string
          diagnostic_id: string
          expires_at: string | null
          group_id: Database["public"]["Enums"]["respondent_group"]
          id: string
          sector_id: string | null
          token: string
        }
        Insert: {
          created_at?: string
          diagnostic_id: string
          expires_at?: string | null
          group_id: Database["public"]["Enums"]["respondent_group"]
          id?: string
          sector_id?: string | null
          token: string
        }
        Update: {
          created_at?: string
          diagnostic_id?: string
          expires_at?: string | null
          group_id?: Database["public"]["Enums"]["respondent_group"]
          id?: string
          sector_id?: string | null
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "diagnostic_share_links_diagnostic_id_fkey"
            columns: ["diagnostic_id"]
            isOneToOne: false
            referencedRelation: "diagnostics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "diagnostic_share_links_sector_id_fkey"
            columns: ["sector_id"]
            isOneToOne: false
            referencedRelation: "organization_sectors"
            referencedColumns: ["id"]
          },
        ]
      }
      diagnostic_templates: {
        Row: {
          created_at: string
          description: string
          id: string
          is_locked: boolean
          name: string
          slug: string
          version: number
        }
        Insert: {
          created_at?: string
          description: string
          id?: string
          is_locked?: boolean
          name: string
          slug: string
          version: number
        }
        Update: {
          created_at?: string
          description?: string
          id?: string
          is_locked?: boolean
          name?: string
          slug?: string
          version?: number
        }
        Relationships: []
      }
      diagnostics: {
        Row: {
          activated_at: string | null
          closed_at: string | null
          created_at: string
          created_by_user_id: string | null
          deadline: string | null
          description: string | null
          general_score: number | null
          id: string
          name: string
          organization_id: string
          status: Database["public"]["Enums"]["diagnostic_status"]
          template_id: string
          updated_at: string
        }
        Insert: {
          activated_at?: string | null
          closed_at?: string | null
          created_at?: string
          created_by_user_id?: string | null
          deadline?: string | null
          description?: string | null
          general_score?: number | null
          id?: string
          name: string
          organization_id: string
          status?: Database["public"]["Enums"]["diagnostic_status"]
          template_id: string
          updated_at?: string
        }
        Update: {
          activated_at?: string | null
          closed_at?: string | null
          created_at?: string
          created_by_user_id?: string | null
          deadline?: string | null
          description?: string | null
          general_score?: number | null
          id?: string
          name?: string
          organization_id?: string
          status?: Database["public"]["Enums"]["diagnostic_status"]
          template_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "diagnostics_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "diagnostics_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "diagnostic_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      dimensions: {
        Row: {
          description: string
          id: string
          name: string
          number: number
          question: string
          short_name: string
          slug: string
        }
        Insert: {
          description: string
          id?: string
          name: string
          number: number
          question: string
          short_name: string
          slug: string
        }
        Update: {
          description?: string
          id?: string
          name?: string
          number?: number
          question?: string
          short_name?: string
          slug?: string
        }
        Relationships: []
      }
      likert_answers: {
        Row: {
          created_at: string
          id: string
          question_id: string
          response_session_id: string
          value: number
        }
        Insert: {
          created_at?: string
          id?: string
          question_id: string
          response_session_id: string
          value: number
        }
        Update: {
          created_at?: string
          id?: string
          question_id?: string
          response_session_id?: string
          value?: number
        }
        Relationships: [
          {
            foreignKeyName: "likert_answers_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "questions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "likert_answers_response_session_id_fkey"
            columns: ["response_session_id"]
            isOneToOne: false
            referencedRelation: "response_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      likert_scale_points: {
        Row: {
          id: string
          label: string
          template_id: string
          value: number
        }
        Insert: {
          id?: string
          label: string
          template_id: string
          value: number
        }
        Update: {
          id?: string
          label?: string
          template_id?: string
          value?: number
        }
        Relationships: [
          {
            foreignKeyName: "likert_scale_points_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "diagnostic_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      management_asset_chunks: {
        Row: {
          asset_id: string
          content: string
          created_at: string
          embedding: string | null
          embedding_model: string | null
          heading_path: string
          id: string
          ordinal: number
          organization_id: string
          token_count: number
          version_id: string
        }
        Insert: {
          asset_id: string
          content: string
          created_at?: string
          embedding?: string | null
          embedding_model?: string | null
          heading_path: string
          id?: string
          ordinal: number
          organization_id: string
          token_count?: number
          version_id: string
        }
        Update: {
          asset_id?: string
          content?: string
          created_at?: string
          embedding?: string | null
          embedding_model?: string | null
          heading_path?: string
          id?: string
          ordinal?: number
          organization_id?: string
          token_count?: number
          version_id?: string
        }
        Relationships: []
      }
      management_asset_versions: {
        Row: {
          asset_id: string
          change_note: string | null
          content: Json
          content_format: Database["public"]["Enums"]["management_asset_content_format"]
          created_at: string
          last_edited_by_user_id: string | null
          created_by_user_id: string | null
          id: string
          index_error: string | null
          index_status: Database["public"]["Enums"]["management_asset_index_status"]
          organization_id: string
          published_at: string | null
          published_by_user_id: string | null
          review_status: Database["public"]["Enums"]["management_asset_version_status"]
          reviewed_at: string | null
          reviewed_by_user_id: string | null
          summary: string | null
          updated_at: string
          version_number: string
        }
        Insert: {
          asset_id: string
          change_note?: string | null
          content: Json
          content_format: Database["public"]["Enums"]["management_asset_content_format"]
          created_at?: string
          last_edited_by_user_id?: string | null
          created_by_user_id?: string | null
          id?: string
          index_error?: string | null
          index_status?: Database["public"]["Enums"]["management_asset_index_status"]
          organization_id: string
          published_at?: string | null
          published_by_user_id?: string | null
          review_status?: Database["public"]["Enums"]["management_asset_version_status"]
          reviewed_at?: string | null
          reviewed_by_user_id?: string | null
          summary?: string | null
          updated_at?: string
          version_number: string
        }
        Update: {
          asset_id?: string
          change_note?: string | null
          content?: Json
          content_format?: Database["public"]["Enums"]["management_asset_content_format"]
          created_at?: string
          last_edited_by_user_id?: string | null
          created_by_user_id?: string | null
          id?: string
          index_error?: string | null
          index_status?: Database["public"]["Enums"]["management_asset_index_status"]
          organization_id?: string
          published_at?: string | null
          published_by_user_id?: string | null
          review_status?: Database["public"]["Enums"]["management_asset_version_status"]
          reviewed_at?: string | null
          reviewed_by_user_id?: string | null
          summary?: string | null
          updated_at?: string
          version_number?: string
        }
        Relationships: []
      }
      management_assets: {
        Row: {
          archived_at: string | null
          assigned_specialist_id: string | null
          category: string | null
          created_at: string
          created_by_user_id: string | null
          current_published_version_id: string | null
          description: string | null
          id: string
          organization_id: string
          owner_label: string | null
          owner_person_id: string | null
          review_cycle: string | null
          status: Database["public"]["Enums"]["management_asset_status"]
          title: string
          type: Database["public"]["Enums"]["management_asset_type"]
          updated_at: string
        }
        Insert: {
          archived_at?: string | null
          assigned_specialist_id?: string | null
          category?: string | null
          created_at?: string
          created_by_user_id?: string | null
          current_published_version_id?: string | null
          description?: string | null
          id?: string
          organization_id: string
          owner_label?: string | null
          owner_person_id?: string | null
          review_cycle?: string | null
          status?: Database["public"]["Enums"]["management_asset_status"]
          title: string
          type: Database["public"]["Enums"]["management_asset_type"]
          updated_at?: string
        }
        Update: {
          archived_at?: string | null
          assigned_specialist_id?: string | null
          category?: string | null
          created_at?: string
          created_by_user_id?: string | null
          current_published_version_id?: string | null
          description?: string | null
          id?: string
          organization_id?: string
          owner_label?: string | null
          owner_person_id?: string | null
          review_cycle?: string | null
          status?: Database["public"]["Enums"]["management_asset_status"]
          title?: string
          type?: Database["public"]["Enums"]["management_asset_type"]
          updated_at?: string
        }
        Relationships: []
      }
      operational_members: {
        Row: {
          area: string
          email: string
          id: string
          name: string
          normalized_email: string | null
          onboarding_link_id: string | null
          operational_role: string
          organization_id: string
          participates_in_area_decisions: boolean
          perceived_responsibilities: string
          rejection_reason: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: Database["public"]["Enums"]["operational_member_status"]
          submitted_at: string
        }
        Insert: {
          area: string
          email: string
          id?: string
          name: string
          normalized_email?: string | null
          onboarding_link_id?: string | null
          operational_role: string
          organization_id: string
          participates_in_area_decisions: boolean
          perceived_responsibilities: string
          rejection_reason?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: Database["public"]["Enums"]["operational_member_status"]
          submitted_at?: string
        }
        Update: {
          area?: string
          email?: string
          id?: string
          name?: string
          normalized_email?: string | null
          onboarding_link_id?: string | null
          operational_role?: string
          organization_id?: string
          participates_in_area_decisions?: boolean
          perceived_responsibilities?: string
          rejection_reason?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: Database["public"]["Enums"]["operational_member_status"]
          submitted_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "operational_members_onboarding_link_id_fkey"
            columns: ["onboarding_link_id"]
            isOneToOne: false
            referencedRelation: "operational_onboarding_links"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "operational_members_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      operational_onboarding_links: {
        Row: {
          created_at: string
          created_by: string | null
          disabled_at: string | null
          id: string
          organization_id: string
          token: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          disabled_at?: string | null
          id?: string
          organization_id: string
          token: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          disabled_at?: string | null
          id?: string
          organization_id?: string
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "operational_onboarding_links_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_members: {
        Row: {
          created_at: string
          id: string
          organization_id: string
          role: Database["public"]["Enums"]["auth_role"]
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          organization_id: string
          role?: Database["public"]["Enums"]["auth_role"]
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          organization_id?: string
          role?: Database["public"]["Enums"]["auth_role"]
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_members_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_module_access: {
        Row: {
          created_at: string
          enabled: boolean
          module_id: string
          organization_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          enabled?: boolean
          module_id: string
          organization_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          enabled?: boolean
          module_id?: string
          organization_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_module_access_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_people: {
        Row: {
          auth_user_id: string | null
          avatar_url: string | null
          created_at: string
          email: string
          id: string
          name: string | null
          normalized_email: string | null
          organization_id: string
          position: string
          status: Database["public"]["Enums"]["organization_person_status"]
          updated_at: string
          verified_at: string | null
        }
        Insert: {
          auth_user_id?: string | null
          avatar_url?: string | null
          created_at?: string
          email: string
          id?: string
          name?: string | null
          normalized_email?: string | null
          organization_id: string
          position: string
          status?: Database["public"]["Enums"]["organization_person_status"]
          updated_at?: string
          verified_at?: string | null
        }
        Update: {
          auth_user_id?: string | null
          avatar_url?: string | null
          created_at?: string
          email?: string
          id?: string
          name?: string | null
          normalized_email?: string | null
          organization_id?: string
          position?: string
          status?: Database["public"]["Enums"]["organization_person_status"]
          updated_at?: string
          verified_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "organization_people_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_sector_memberships: {
        Row: {
          created_at: string
          id: string
          organization_id: string
          person_id: string
          role: Database["public"]["Enums"]["organization_membership_role"]
          sector_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          organization_id: string
          person_id: string
          role: Database["public"]["Enums"]["organization_membership_role"]
          sector_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          organization_id?: string
          person_id?: string
          role?: Database["public"]["Enums"]["organization_membership_role"]
          sector_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_sector_memberships_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organization_sector_memberships_person_id_fkey"
            columns: ["person_id"]
            isOneToOne: false
            referencedRelation: "organization_people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organization_sector_memberships_person_id_organization_id_fkey"
            columns: ["person_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "organization_people"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "organization_sector_memberships_sector_id_fkey"
            columns: ["sector_id"]
            isOneToOne: false
            referencedRelation: "organization_sectors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "organization_sector_memberships_sector_id_organization_id_fkey"
            columns: ["sector_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "organization_sectors"
            referencedColumns: ["id", "organization_id"]
          },
        ]
      }
      organization_sectors: {
        Row: {
          active: boolean
          created_at: string
          id: string
          name: string
          normalized_name: string | null
          organization_id: string
          updated_at: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          name: string
          normalized_name?: string | null
          organization_id: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          name?: string
          normalized_name?: string | null
          organization_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_sectors_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organizations: {
        Row: {
          created_at: string
          domain: string | null
          employee_count: number
          id: string
          name: string
          operational_onboarding_completed_at: string | null
          operational_onboarding_required: boolean
          updated_at: string
        }
        Insert: {
          created_at?: string
          domain?: string | null
          employee_count?: number
          id?: string
          name: string
          operational_onboarding_completed_at?: string | null
          operational_onboarding_required?: boolean
          updated_at?: string
        }
        Update: {
          created_at?: string
          domain?: string | null
          employee_count?: number
          id?: string
          name?: string
          operational_onboarding_completed_at?: string | null
          operational_onboarding_required?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      questions: {
        Row: {
          dimension_id: string
          id: string
          is_locked: boolean
          order_index: number
          template_id: string
          text: string
        }
        Insert: {
          dimension_id: string
          id?: string
          is_locked?: boolean
          order_index: number
          template_id: string
          text: string
        }
        Update: {
          dimension_id?: string
          id?: string
          is_locked?: boolean
          order_index?: number
          template_id?: string
          text?: string
        }
        Relationships: [
          {
            foreignKeyName: "questions_dimension_id_fkey"
            columns: ["dimension_id"]
            isOneToOne: false
            referencedRelation: "dimensions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "questions_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "diagnostic_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      respondents: {
        Row: {
          created_at: string
          diagnostic_id: string
          email: string
          group_id: Database["public"]["Enums"]["respondent_group"]
          id: string
          name: string
          normalized_email: string | null
          role: string
        }
        Insert: {
          created_at?: string
          diagnostic_id: string
          email: string
          group_id: Database["public"]["Enums"]["respondent_group"]
          id?: string
          name: string
          normalized_email?: string | null
          role: string
        }
        Update: {
          created_at?: string
          diagnostic_id?: string
          email?: string
          group_id?: Database["public"]["Enums"]["respondent_group"]
          id?: string
          name?: string
          normalized_email?: string | null
          role?: string
        }
        Relationships: [
          {
            foreignKeyName: "respondents_diagnostic_id_fkey"
            columns: ["diagnostic_id"]
            isOneToOne: false
            referencedRelation: "diagnostics"
            referencedColumns: ["id"]
          },
        ]
      }
      response_sessions: {
        Row: {
          diagnostic_id: string
          group_id: Database["public"]["Enums"]["respondent_group"]
          id: string
          respondent_id: string | null
          share_link_id: string
          started_at: string
          status: Database["public"]["Enums"]["response_session_status"]
          submitted_at: string | null
        }
        Insert: {
          diagnostic_id: string
          group_id: Database["public"]["Enums"]["respondent_group"]
          id?: string
          respondent_id?: string | null
          share_link_id: string
          started_at?: string
          status?: Database["public"]["Enums"]["response_session_status"]
          submitted_at?: string | null
        }
        Update: {
          diagnostic_id?: string
          group_id?: Database["public"]["Enums"]["respondent_group"]
          id?: string
          respondent_id?: string | null
          share_link_id?: string
          started_at?: string
          status?: Database["public"]["Enums"]["response_session_status"]
          submitted_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "response_sessions_diagnostic_id_fkey"
            columns: ["diagnostic_id"]
            isOneToOne: false
            referencedRelation: "diagnostics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "response_sessions_respondent_id_fkey"
            columns: ["respondent_id"]
            isOneToOne: true
            referencedRelation: "respondents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "response_sessions_share_link_id_fkey"
            columns: ["share_link_id"]
            isOneToOne: false
            referencedRelation: "diagnostic_share_links"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      search_management_asset_chunks_for_organization: {
        Args: {
          query_embedding?: string | null
          query_embedding_model?: string | null
          query_text: string
          result_limit?: number
          target_organization_id: string
        }
        Returns: {
          asset_id: string
          asset_type: Database["public"]["Enums"]["management_asset_type"]
          chunk_id: string
          content: string
          heading_path: string
          published_at: string
          score: number
          text_rank: number | null
          title: string
          vector_similarity: number | null
          version_id: string
          version_number: string
        }[]
      }
      omdx_question_aggregates: {
        Args: { diagnostic_ids: string[] }
        Returns: {
          diagnostic_id: string
          dimension_description: string
          dimension_id: string
          dimension_name: string
          dimension_number: number
          dimension_question: string
          dimension_short_name: string
          dimension_slug: string
          founder_count: number
          founder_score: number
          leadership_count: number
          leadership_score: number
          operation_count: number
          operation_score: number
          question_id: string
          question_order_index: number
          question_text: string
          response_count: number
          score: number
          variance: number
        }[]
      }
    }
    Enums: {
      acquisition_account_provider: "google" | "password"
      acquisition_campaign_status: "ativo" | "pausado"
      acquisition_form_field_type:
        | "text"
        | "email"
        | "phone"
        | "number"
        | "select"
        | "textarea"
      acquisition_lead_status: "lead" | "pending_company" | "account_created"
      asset_answer_feedback_value: "util" | "nao_util"
      asset_question_status: "respondida" | "insuficiente" | "erro"
      auth_role: "superadmin" | "admin" | "cliente"
      diagnostic_status: "rascunho" | "ativo" | "encerrado"
      management_asset_content_format: "markdown" | "json"
      management_asset_index_status:
        | "pendente"
        | "processando"
        | "pronto"
        | "erro"
      management_asset_status:
        | "rascunho"
        | "em_revisao"
        | "pronto_para_publicar"
        | "publicado"
        | "arquivado"
      management_asset_type:
        | "sop"
        | "playbook"
        | "politica"
        | "governanca"
        | "raci"
        | "checklist"
        | "criterio_qualidade"
        | "template"
        | "outro"
      management_asset_version_status:
        | "rascunho"
        | "em_revisao"
        | "pronto_para_publicar"
        | "publicado"
        | "substituido"
      operational_member_status: "aprovado" | "pendente_aprovacao" | "rejeitado"
      organization_membership_role: "lideranca" | "membro"
      organization_person_status: "convite_pendente" | "ativo" | "inativo"
      respondent_group: "fundador" | "lideranca" | "operacao"
      response_session_status: "iniciado" | "concluido"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  app_private: {
    Enums: {
      email_delivery_status: ["pendente", "enviado", "falhou"],
      leadership_invitation_status: [
        "pendente",
        "aceito",
        "expirado",
        "revogado",
      ],
    },
  },
  next_auth: {
    Enums: {},
  },
  public: {
    Enums: {
      acquisition_account_provider: ["google", "password"],
      acquisition_campaign_status: ["ativo", "pausado"],
      acquisition_form_field_type: [
        "text",
        "email",
        "phone",
        "number",
        "select",
        "textarea",
      ],
      acquisition_lead_status: ["lead", "pending_company", "account_created"],
      auth_role: ["superadmin", "admin", "cliente"],
      diagnostic_status: ["rascunho", "ativo", "encerrado"],
      operational_member_status: [
        "aprovado",
        "pendente_aprovacao",
        "rejeitado",
      ],
      organization_membership_role: ["lideranca", "membro"],
      organization_person_status: ["convite_pendente", "ativo", "inativo"],
      respondent_group: ["fundador", "lideranca", "operacao"],
      response_session_status: ["iniciado", "concluido"],
    },
  },
} as const
