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
    PostgrestVersion: "14.4"
  }
  public: {
    Tables: {
      ai_usage_log: {
        Row: {
          created_at: string | null
          estimated_cost_usd: number | null
          fn: string
          id: string
          input_tokens: number | null
          model: string | null
          output_tokens: number | null
        }
        Insert: {
          created_at?: string | null
          estimated_cost_usd?: number | null
          fn?: string
          id?: string
          input_tokens?: number | null
          model?: string | null
          output_tokens?: number | null
        }
        Update: {
          created_at?: string | null
          estimated_cost_usd?: number | null
          fn?: string
          id?: string
          input_tokens?: number | null
          model?: string | null
          output_tokens?: number | null
        }
        Relationships: []
      }
      annual_client_projections: {
        Row: {
          client_id: string
          created_at: string | null
          growth_strategy: string | null
          id: string
          key_objectives: string | null
          risks: string | null
          strategy_id: string
          total_annual_target: number | null
          updated_at: string | null
        }
        Insert: {
          client_id: string
          created_at?: string | null
          growth_strategy?: string | null
          id?: string
          key_objectives?: string | null
          risks?: string | null
          strategy_id: string
          total_annual_target?: number | null
          updated_at?: string | null
        }
        Update: {
          client_id?: string
          created_at?: string | null
          growth_strategy?: string | null
          id?: string
          key_objectives?: string | null
          risks?: string | null
          strategy_id?: string
          total_annual_target?: number | null
          updated_at?: string | null
        }
        Relationships: []
      }
      annual_monthly_targets: {
        Row: {
          created_at: string | null
          id: string
          month: number
          notes: string | null
          projection_id: string
          revenue_target: number | null
          updated_at: string | null
        }
        Insert: {
          created_at?: string | null
          id?: string
          month: number
          notes?: string | null
          projection_id: string
          revenue_target?: number | null
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          id?: string
          month?: number
          notes?: string | null
          projection_id?: string
          revenue_target?: number | null
          updated_at?: string | null
        }
        Relationships: []
      }
      annual_objectives: {
        Row: {
          created_at: string | null
          description: string | null
          due_quarter: number | null
          id: string
          objective_title: string
          priority: number | null
          status: string | null
          strategy_id: string
          success_metrics: string | null
          updated_at: string | null
        }
        Insert: {
          created_at?: string | null
          description?: string | null
          due_quarter?: number | null
          id?: string
          objective_title: string
          priority?: number | null
          status?: string | null
          strategy_id: string
          success_metrics?: string | null
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          description?: string | null
          due_quarter?: number | null
          id?: string
          objective_title?: string
          priority?: number | null
          status?: string | null
          strategy_id?: string
          success_metrics?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      annual_strategy: {
        Row: {
          created_at: string | null
          created_by: string | null
          id: string
          key_initiatives: string | null
          main_challenges: string | null
          updated_at: string | null
          vision: string | null
          year: number
        }
        Insert: {
          created_at?: string | null
          created_by?: string | null
          id?: string
          key_initiatives?: string | null
          main_challenges?: string | null
          updated_at?: string | null
          vision?: string | null
          year: number
        }
        Update: {
          created_at?: string | null
          created_by?: string | null
          id?: string
          key_initiatives?: string | null
          main_challenges?: string | null
          updated_at?: string | null
          vision?: string | null
          year?: number
        }
        Relationships: []
      }
      app_settings: {
        Row: {
          key: string
          updated_at: string
          updated_by: string | null
          value: Json
        }
        Insert: {
          key: string
          updated_at?: string
          updated_by?: string | null
          value?: Json
        }
        Update: {
          key?: string
          updated_at?: string
          updated_by?: string | null
          value?: Json
        }
        Relationships: []
      }
      canvas_cadence_conditions: {
        Row: {
          condition_type: string
          created_at: string | null
          id: string
          sort_order: number
          step_id: string
          target_action: string
          target_stage_name: string | null
          target_step_id: string | null
          task_description: string | null
          updated_at: string | null
          wait_days: number
        }
        Insert: {
          condition_type: string
          created_at?: string | null
          id?: string
          sort_order?: number
          step_id: string
          target_action: string
          target_stage_name?: string | null
          target_step_id?: string | null
          task_description?: string | null
          updated_at?: string | null
          wait_days?: number
        }
        Update: {
          condition_type?: string
          created_at?: string | null
          id?: string
          sort_order?: number
          step_id?: string
          target_action?: string
          target_stage_name?: string | null
          target_step_id?: string | null
          task_description?: string | null
          updated_at?: string | null
          wait_days?: number
        }
        Relationships: []
      }
      canvas_cadence_flows: {
        Row: {
          canvas_id: string
          created_at: string | null
          description: string | null
          id: string
          is_active: boolean | null
          name: string
          target_stage_id: string | null
          updated_at: string | null
        }
        Insert: {
          canvas_id: string
          created_at?: string | null
          description?: string | null
          id?: string
          is_active?: boolean | null
          name: string
          target_stage_id?: string | null
          updated_at?: string | null
        }
        Update: {
          canvas_id?: string
          created_at?: string | null
          description?: string | null
          id?: string
          is_active?: boolean | null
          name?: string
          target_stage_id?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      canvas_cadence_step_copies: {
        Row: {
          copy_template: string | null
          created_at: string | null
          id: string
          sort_order: number
          step_id: string
          subject: string | null
          updated_at: string | null
          version_label: string
        }
        Insert: {
          copy_template?: string | null
          created_at?: string | null
          id?: string
          sort_order?: number
          step_id: string
          subject?: string | null
          updated_at?: string | null
          version_label?: string
        }
        Update: {
          copy_template?: string | null
          created_at?: string | null
          id?: string
          sort_order?: number
          step_id?: string
          subject?: string | null
          updated_at?: string | null
          version_label?: string
        }
        Relationships: []
      }
      canvas_cadence_steps: {
        Row: {
          action_type: string
          cadence_flow_id: string
          call_script: string | null
          channel: string
          copy_template: string | null
          created_at: string | null
          day_number: number
          id: string
          notes: string | null
          sort_order: number | null
          subject: string | null
          updated_at: string | null
        }
        Insert: {
          action_type: string
          cadence_flow_id: string
          call_script?: string | null
          channel: string
          copy_template?: string | null
          created_at?: string | null
          day_number: number
          id?: string
          notes?: string | null
          sort_order?: number | null
          subject?: string | null
          updated_at?: string | null
        }
        Update: {
          action_type?: string
          cadence_flow_id?: string
          call_script?: string | null
          channel?: string
          copy_template?: string | null
          created_at?: string | null
          day_number?: number
          id?: string
          notes?: string | null
          sort_order?: number | null
          subject?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      canvas_email_templates: {
        Row: {
          body_template: string
          canvas_id: string | null
          category: string
          client_id: string
          created_at: string | null
          created_by: string | null
          id: string
          stage_config_id: string | null
          subject_line: string | null
          title: string
          updated_at: string | null
          use_count: number | null
        }
        Insert: {
          body_template: string
          canvas_id?: string | null
          category?: string
          client_id: string
          created_at?: string | null
          created_by?: string | null
          id?: string
          stage_config_id?: string | null
          subject_line?: string | null
          title: string
          updated_at?: string | null
          use_count?: number | null
        }
        Update: {
          body_template?: string
          canvas_id?: string | null
          category?: string
          client_id?: string
          created_at?: string | null
          created_by?: string | null
          id?: string
          stage_config_id?: string | null
          subject_line?: string | null
          title?: string
          updated_at?: string | null
          use_count?: number | null
        }
        Relationships: []
      }
      canvas_logins: {
        Row: {
          canvas_id: string
          created_at: string
          created_by: string | null
          id: string
          login_url: string | null
          notes: string | null
          password_hint: string | null
          platform_name: string
          updated_at: string
          username: string | null
        }
        Insert: {
          canvas_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          login_url?: string | null
          notes?: string | null
          password_hint?: string | null
          platform_name: string
          updated_at?: string
          username?: string | null
        }
        Update: {
          canvas_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          login_url?: string | null
          notes?: string | null
          password_hint?: string | null
          platform_name?: string
          updated_at?: string
          username?: string | null
        }
        Relationships: []
      }
      canvas_objections: {
        Row: {
          canvas_id: string | null
          client_id: string | null
          created_at: string | null
          created_by: string | null
          effectiveness_score: number | null
          id: string
          objection_category: string
          objection_text: string
          response_template: string | null
          stage_config_id: string | null
          updated_at: string | null
          use_count: number | null
        }
        Insert: {
          canvas_id?: string | null
          client_id?: string | null
          created_at?: string | null
          created_by?: string | null
          effectiveness_score?: number | null
          id?: string
          objection_category: string
          objection_text: string
          response_template?: string | null
          stage_config_id?: string | null
          updated_at?: string | null
          use_count?: number | null
        }
        Update: {
          canvas_id?: string | null
          client_id?: string | null
          created_at?: string | null
          created_by?: string | null
          effectiveness_score?: number | null
          id?: string
          objection_category?: string
          objection_text?: string
          response_template?: string | null
          stage_config_id?: string | null
          updated_at?: string | null
          use_count?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "canvas_objections_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      canvas_processes: {
        Row: {
          canvas_id: string
          created_at: string
          created_by: string | null
          description: string | null
          frequency: string | null
          id: string
          is_active: boolean | null
          name: string
          responsible: string | null
          sort_order: number | null
          steps: string | null
          updated_at: string
        }
        Insert: {
          canvas_id: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          frequency?: string | null
          id?: string
          is_active?: boolean | null
          name: string
          responsible?: string | null
          sort_order?: number | null
          steps?: string | null
          updated_at?: string
        }
        Update: {
          canvas_id?: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          frequency?: string | null
          id?: string
          is_active?: boolean | null
          name?: string
          responsible?: string | null
          sort_order?: number | null
          steps?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      canvas_stage_config: {
        Row: {
          advancement_goal: number | null
          canvas_id: string
          created_at: string | null
          exit_validation: string | null
          id: string
          loss_reasons: string[] | null
          objective: string | null
          observations: string | null
          pipedrive_stage_id: string
          stage_name: string
          stage_order: number
          stagnation_days: number | null
          target_conversion_rate: number | null
          updated_at: string | null
        }
        Insert: {
          advancement_goal?: number | null
          canvas_id: string
          created_at?: string | null
          exit_validation?: string | null
          id?: string
          loss_reasons?: string[] | null
          objective?: string | null
          observations?: string | null
          pipedrive_stage_id: string
          stage_name: string
          stage_order?: number
          stagnation_days?: number | null
          target_conversion_rate?: number | null
          updated_at?: string | null
        }
        Update: {
          advancement_goal?: number | null
          canvas_id?: string
          created_at?: string | null
          exit_validation?: string | null
          id?: string
          loss_reasons?: string[] | null
          objective?: string | null
          observations?: string | null
          pipedrive_stage_id?: string
          stage_name?: string
          stage_order?: number
          stagnation_days?: number | null
          target_conversion_rate?: number | null
          updated_at?: string | null
        }
        Relationships: []
      }
      checkin_audit_log: {
        Row: {
          action: string
          client_id: string | null
          id: string
          new_data: Json | null
          old_data: Json | null
          performed_at: string
          performed_by: string | null
          record_id: string
          table_name: string
          user_id: string | null
        }
        Insert: {
          action: string
          client_id?: string | null
          id?: string
          new_data?: Json | null
          old_data?: Json | null
          performed_at?: string
          performed_by?: string | null
          record_id: string
          table_name: string
          user_id?: string | null
        }
        Update: {
          action?: string
          client_id?: string | null
          id?: string
          new_data?: Json | null
          old_data?: Json | null
          performed_at?: string
          performed_by?: string | null
          record_id?: string
          table_name?: string
          user_id?: string | null
        }
        Relationships: []
      }
      checkin_pause_dates: {
        Row: {
          created_at: string | null
          created_by: string | null
          id: string
          pause_date: string
          reason: string | null
        }
        Insert: {
          created_at?: string | null
          created_by?: string | null
          id?: string
          pause_date: string
          reason?: string | null
        }
        Update: {
          created_at?: string | null
          created_by?: string | null
          id?: string
          pause_date?: string
          reason?: string | null
        }
        Relationships: []
      }
      client_bottlenecks: {
        Row: {
          bottleneck_type: string | null
          client_id: string
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          is_active: boolean | null
          pipeline_id: string | null
          stage_id: string | null
          updated_at: string
        }
        Insert: {
          bottleneck_type?: string | null
          client_id: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_active?: boolean | null
          pipeline_id?: string | null
          stage_id?: string | null
          updated_at?: string
        }
        Update: {
          bottleneck_type?: string | null
          client_id?: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          is_active?: boolean | null
          pipeline_id?: string | null
          stage_id?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      client_brand_voice: {
        Row: {
          client_id: string
          created_at: string
          donts: string[]
          dos: string[]
          example_messages: Json
          language: string
          sender_name: string | null
          learned_rules: Json
          tone: string | null
          updated_at: string
          updated_by: string | null
          voice_description: string | null
        }
        Insert: {
          client_id: string
          created_at?: string
          donts?: string[]
          dos?: string[]
          example_messages?: Json
          language?: string
          sender_name?: string | null
          learned_rules?: Json
          tone?: string | null
          updated_at?: string
          updated_by?: string | null
          voice_description?: string | null
        }
        Update: {
          client_id?: string
          created_at?: string
          donts?: string[]
          dos?: string[]
          example_messages?: Json
          language?: string
          sender_name?: string | null
          learned_rules?: Json
          tone?: string | null
          updated_at?: string
          updated_by?: string | null
          voice_description?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "client_brand_voice_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: true
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      client_catalog_items: {
        Row: {
          client_id: string
          created_at: string
          description: string | null
          id: string
          image_url: string | null
          in_stock: boolean
          name: string
          origin: string | null
          price: number | null
          roast: string | null
          sort_order: number
          source: string
          updated_at: string
          url: string | null
        }
        Insert: {
          client_id: string
          created_at?: string
          description?: string | null
          id?: string
          image_url?: string | null
          in_stock?: boolean
          name: string
          origin?: string | null
          price?: number | null
          roast?: string | null
          sort_order?: number
          source?: string
          updated_at?: string
          url?: string | null
        }
        Update: {
          client_id?: string
          created_at?: string
          description?: string | null
          id?: string
          image_url?: string | null
          in_stock?: boolean
          name?: string
          origin?: string | null
          price?: number | null
          roast?: string | null
          sort_order?: number
          source?: string
          updated_at?: string
          url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "client_catalog_items_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      client_commercial_terms: {
        Row: {
          client_id: string
          created_at: string
          free_shipping_notes: string | null
          free_shipping_threshold: number | null
          moq_unit: string | null
          moq_value: number | null
          notes: string | null
          source_url: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          client_id: string
          created_at?: string
          free_shipping_notes?: string | null
          free_shipping_threshold?: number | null
          moq_unit?: string | null
          moq_value?: number | null
          notes?: string | null
          source_url?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          client_id?: string
          created_at?: string
          free_shipping_notes?: string | null
          free_shipping_threshold?: number | null
          moq_unit?: string | null
          moq_value?: number | null
          notes?: string | null
          source_url?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "client_commercial_terms_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: true
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      client_documents: {
        Row: {
          category: string | null
          client_id: string
          created_at: string | null
          created_by: string | null
          description: string | null
          file_path: string
          file_size: number | null
          file_type: string | null
          id: string
          name: string
          updated_at: string | null
        }
        Insert: {
          category?: string | null
          client_id: string
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          file_path: string
          file_size?: number | null
          file_type?: string | null
          id?: string
          name: string
          updated_at?: string | null
        }
        Update: {
          category?: string | null
          client_id?: string
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          file_path?: string
          file_size?: number | null
          file_type?: string | null
          id?: string
          name?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      client_links: {
        Row: {
          client_id: string
          created_at: string | null
          created_by: string | null
          description: string | null
          id: string
          title: string
          updated_at: string | null
          url: string
        }
        Insert: {
          client_id: string
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          id?: string
          title: string
          updated_at?: string | null
          url: string
        }
        Update: {
          client_id?: string
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          id?: string
          title?: string
          updated_at?: string | null
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_links_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      client_logins: {
        Row: {
          client_id: string
          created_at: string | null
          created_by: string | null
          id: string
          login_url: string | null
          notes: string | null
          password_hint: string | null
          platform_name: string
          updated_at: string | null
          username: string | null
        }
        Insert: {
          client_id: string
          created_at?: string | null
          created_by?: string | null
          id?: string
          login_url?: string | null
          notes?: string | null
          password_hint?: string | null
          platform_name: string
          updated_at?: string | null
          username?: string | null
        }
        Update: {
          client_id?: string
          created_at?: string | null
          created_by?: string | null
          id?: string
          login_url?: string | null
          notes?: string | null
          password_hint?: string | null
          platform_name?: string
          updated_at?: string | null
          username?: string | null
        }
        Relationships: []
      }
      client_methodology_steps: {
        Row: {
          client_id: string
          completed_at: string | null
          created_at: string
          id: string
          notes: string | null
          status: string
          step_name: string
          step_number: number
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          client_id: string
          completed_at?: string | null
          created_at?: string
          id?: string
          notes?: string | null
          status?: string
          step_name: string
          step_number: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          client_id?: string
          completed_at?: string | null
          created_at?: string
          id?: string
          notes?: string | null
          status?: string
          step_name?: string
          step_number?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      client_offers: {
        Row: {
          catalog_item_id: string | null
          client_id: string
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          sort_order: number
          status: string
          terms: string | null
          title: string
          updated_at: string
          valid_until: string | null
        }
        Insert: {
          catalog_item_id?: string | null
          client_id: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          sort_order?: number
          status?: string
          terms?: string | null
          title: string
          updated_at?: string
          valid_until?: string | null
        }
        Update: {
          catalog_item_id?: string | null
          client_id?: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          sort_order?: number
          status?: string
          terms?: string | null
          title?: string
          updated_at?: string
          valid_until?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "client_offers_catalog_item_id_fkey"
            columns: ["catalog_item_id"]
            isOneToOne: false
            referencedRelation: "client_catalog_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_offers_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      client_portal_kpis: {
        Row: {
          client_id: string
          created_at: string
          id: string
          kpi_key: string
          sort_order: number
          updated_at: string
          visible: boolean
        }
        Insert: {
          client_id: string
          created_at?: string
          id?: string
          kpi_key: string
          sort_order?: number
          updated_at?: string
          visible?: boolean
        }
        Update: {
          client_id?: string
          created_at?: string
          id?: string
          kpi_key?: string
          sort_order?: number
          updated_at?: string
          visible?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "client_portal_kpis_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      client_portal_sections: {
        Row: {
          client_id: string
          created_at: string
          id: string
          section_key: string
          sort_order: number
          updated_at: string
          visible: boolean
        }
        Insert: {
          client_id: string
          created_at?: string
          id?: string
          section_key: string
          sort_order?: number
          updated_at?: string
          visible?: boolean
        }
        Update: {
          client_id?: string
          created_at?: string
          id?: string
          section_key?: string
          sort_order?: number
          updated_at?: string
          visible?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "client_portal_sections_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      client_strategy_focus: {
        Row: {
          body: string | null
          client_id: string
          created_at: string
          gaps: string | null
          headline: string | null
          id: string
          metrics: Json
          period_label: string | null
          plan: string | null
          revenue_target: number | null
          summary: string | null
          target_aov: number | null
          updated_at: string
          wins: string | null
        }
        Insert: {
          body?: string | null
          client_id: string
          created_at?: string
          gaps?: string | null
          headline?: string | null
          id?: string
          metrics?: Json
          period_label?: string | null
          plan?: string | null
          revenue_target?: number | null
          summary?: string | null
          target_aov?: number | null
          updated_at?: string
          wins?: string | null
        }
        Update: {
          body?: string | null
          client_id?: string
          created_at?: string
          gaps?: string | null
          headline?: string | null
          id?: string
          metrics?: Json
          period_label?: string | null
          plan?: string | null
          revenue_target?: number | null
          summary?: string | null
          target_aov?: number | null
          updated_at?: string
          wins?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "client_strategy_focus_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: true
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      client_user_assignments: {
        Row: {
          client_id: string
          created_at: string | null
          id: string
          user_id: string
        }
        Insert: {
          client_id: string
          created_at?: string | null
          id?: string
          user_id: string
        }
        Update: {
          client_id?: string
          created_at?: string | null
          id?: string
          user_id?: string
        }
        Relationships: []
      }
      clients: {
        Row: {
          country: string | null
          created_at: string | null
          cs_pipeline_ids: string | null
          currency: string | null
          excluded_owner_emails: string[] | null
          google_calendar_access_token: string | null
          google_calendar_email: string | null
          google_calendar_expires_at: string | null
          google_calendar_refresh_token: string | null
          id: string
          is_active: boolean | null
          last_deals_sync: string | null
          last_pipedrive_sync: string | null
          logo_url: string | null
          name: string
          new_wallet_pipeline_ids: string | null
          pipedrive_api_key: string | null
          pipedrive_pipeline_id: string | null
          pipedrive_webhook_enabled_at: string | null
          pipedrive_webhook_secret: string | null
          pipedrive_webhook_token: string | null
          pipedrive_won_stage_ids: string[] | null
          updated_at: string | null
        }
        Insert: {
          country?: string | null
          created_at?: string | null
          cs_pipeline_ids?: string | null
          currency?: string | null
          excluded_owner_emails?: string[] | null
          google_calendar_access_token?: string | null
          google_calendar_email?: string | null
          google_calendar_expires_at?: string | null
          google_calendar_refresh_token?: string | null
          id?: string
          is_active?: boolean | null
          last_deals_sync?: string | null
          last_pipedrive_sync?: string | null
          logo_url?: string | null
          name: string
          new_wallet_pipeline_ids?: string | null
          pipedrive_api_key?: string | null
          pipedrive_pipeline_id?: string | null
          pipedrive_webhook_enabled_at?: string | null
          pipedrive_webhook_secret?: string | null
          pipedrive_webhook_token?: string | null
          pipedrive_won_stage_ids?: string[] | null
          updated_at?: string | null
        }
        Update: {
          country?: string | null
          created_at?: string | null
          cs_pipeline_ids?: string | null
          currency?: string | null
          excluded_owner_emails?: string[] | null
          google_calendar_access_token?: string | null
          google_calendar_email?: string | null
          google_calendar_expires_at?: string | null
          google_calendar_refresh_token?: string | null
          id?: string
          is_active?: boolean | null
          last_deals_sync?: string | null
          last_pipedrive_sync?: string | null
          logo_url?: string | null
          name?: string
          new_wallet_pipeline_ids?: string | null
          pipedrive_api_key?: string | null
          pipedrive_pipeline_id?: string | null
          pipedrive_webhook_enabled_at?: string | null
          pipedrive_webhook_secret?: string | null
          pipedrive_webhook_token?: string | null
          pipedrive_won_stage_ids?: string[] | null
          updated_at?: string | null
        }
        Relationships: []
      }
      commission_confirmations: {
        Row: {
          created_at: string
          employee_confirmed_at: string | null
          employee_corrections: Json | null
          employee_note: string | null
          employee_status: string | null
          id: string
          manager_confirmed_at: string | null
          manager_confirmed_by: string | null
          profile_id: string
          reference_month: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          employee_confirmed_at?: string | null
          employee_corrections?: Json | null
          employee_note?: string | null
          employee_status?: string | null
          id?: string
          manager_confirmed_at?: string | null
          manager_confirmed_by?: string | null
          profile_id: string
          reference_month: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          employee_confirmed_at?: string | null
          employee_corrections?: Json | null
          employee_note?: string | null
          employee_status?: string | null
          id?: string
          manager_confirmed_at?: string | null
          manager_confirmed_by?: string | null
          profile_id?: string
          reference_month?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "commission_confirmations_manager_confirmed_by_fkey"
            columns: ["manager_confirmed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commission_confirmations_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      commission_overrides: {
        Row: {
          created_at: string
          id: string
          motivo: string | null
          profile_id: string
          reference_month: string
          updated_at: string
          updated_by: string | null
          valor: number
          valor_calculado: number | null
        }
        Insert: {
          created_at?: string
          id?: string
          motivo?: string | null
          profile_id: string
          reference_month: string
          updated_at?: string
          updated_by?: string | null
          valor: number
          valor_calculado?: number | null
        }
        Update: {
          created_at?: string
          id?: string
          motivo?: string | null
          profile_id?: string
          reference_month?: string
          updated_at?: string
          updated_by?: string | null
          valor?: number
          valor_calculado?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "commission_overrides_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "commission_overrides_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      commission_rules: {
        Row: {
          activity_type: string | null
          bonus_amount: number | null
          bonus_threshold: number | null
          client_id: string | null
          created_at: string | null
          excluded_user_ids: string | null
          fixed_amount: string | null
          id: string
          is_active: boolean | null
          percentage: number | null
          product_type: string | null
          rule_type: string
          scope: string | null
          target_role: string | null
          target_user_ids: string | null
          updated_at: string | null
          user_id: string | null
        }
        Insert: {
          activity_type?: string | null
          bonus_amount?: number | null
          bonus_threshold?: number | null
          client_id?: string | null
          created_at?: string | null
          excluded_user_ids?: string | null
          fixed_amount?: string | null
          id?: string
          is_active?: boolean | null
          percentage?: number | null
          product_type?: string | null
          rule_type: string
          scope?: string | null
          target_role?: string | null
          target_user_ids?: string | null
          updated_at?: string | null
          user_id?: string | null
        }
        Update: {
          activity_type?: string | null
          bonus_amount?: number | null
          bonus_threshold?: number | null
          client_id?: string | null
          created_at?: string | null
          excluded_user_ids?: string | null
          fixed_amount?: string | null
          id?: string
          is_active?: boolean | null
          percentage?: number | null
          product_type?: string | null
          rule_type?: string
          scope?: string | null
          target_role?: string | null
          target_user_ids?: string | null
          updated_at?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      company_holidays: {
        Row: {
          client_id: string
          created_at: string | null
          created_by: string | null
          holiday_date: string
          id: string
          name: string | null
        }
        Insert: {
          client_id: string
          created_at?: string | null
          created_by?: string | null
          holiday_date: string
          id?: string
          name?: string | null
        }
        Update: {
          client_id?: string
          created_at?: string | null
          created_by?: string | null
          holiday_date?: string
          id?: string
          name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "company_holidays_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      contract_drafts: {
        Row: {
          cidade_assinatura: string | null
          contract_type: string | null
          contratada_cnpj: string | null
          contratada_endereco: string | null
          contratada_nome: string | null
          created_at: string
          data_assinatura: string | null
          data_inicio: string | null
          estagio: Json | null
          id: string
          nome_completo: string | null
          profile_id: string
          role: string | null
          telefone: string | null
          updated_at: string
          updated_by: string | null
          valor_mensal: number | null
        }
        Insert: {
          cidade_assinatura?: string | null
          contract_type?: string | null
          contratada_cnpj?: string | null
          contratada_endereco?: string | null
          contratada_nome?: string | null
          created_at?: string
          data_assinatura?: string | null
          data_inicio?: string | null
          estagio?: Json | null
          id?: string
          nome_completo?: string | null
          profile_id: string
          role?: string | null
          telefone?: string | null
          updated_at?: string
          updated_by?: string | null
          valor_mensal?: number | null
        }
        Update: {
          cidade_assinatura?: string | null
          contract_type?: string | null
          contratada_cnpj?: string | null
          contratada_endereco?: string | null
          contratada_nome?: string | null
          created_at?: string
          data_assinatura?: string | null
          data_inicio?: string | null
          estagio?: Json | null
          id?: string
          nome_completo?: string | null
          profile_id?: string
          role?: string | null
          telefone?: string | null
          updated_at?: string
          updated_by?: string | null
          valor_mensal?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "contract_drafts_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      copilot_captures: {
        Row: {
          channel: string | null
          client_id: string
          created_at: string
          error_message: string | null
          extracted: Json | null
          id: string
          image_path: string | null
          match_confidence: number | null
          matched_deal_pipedrive_id: string | null
          matched_person_pipedrive_id: string | null
          processed_at: string | null
          raw_text: string | null
          source: string
          status: string
          user_id: string
        }
        Insert: {
          channel?: string | null
          client_id: string
          created_at?: string
          error_message?: string | null
          extracted?: Json | null
          id?: string
          image_path?: string | null
          match_confidence?: number | null
          matched_deal_pipedrive_id?: string | null
          matched_person_pipedrive_id?: string | null
          processed_at?: string | null
          raw_text?: string | null
          source: string
          status?: string
          user_id: string
        }
        Update: {
          channel?: string | null
          client_id?: string
          created_at?: string
          error_message?: string | null
          extracted?: Json | null
          id?: string
          image_path?: string | null
          match_confidence?: number | null
          matched_deal_pipedrive_id?: string | null
          matched_person_pipedrive_id?: string | null
          processed_at?: string | null
          raw_text?: string | null
          source?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "copilot_captures_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      copilot_dismissed_items: {
        Row: {
          client_id: string
          created_at: string
          id: string
          item_kind: string
          pipedrive_id: string
          user_id: string
        }
        Insert: {
          client_id: string
          created_at?: string
          id?: string
          item_kind: string
          pipedrive_id: string
          user_id: string
        }
        Update: {
          client_id?: string
          created_at?: string
          id?: string
          item_kind?: string
          pipedrive_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "copilot_dismissed_items_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      copilot_eval_cases: {
        Row: {
          client_id: string | null
          created_at: string
          created_by: string | null
          criteria: string
          id: string
          is_active: boolean
          source_suggestion_id: string | null
          source_trace_id: string | null
          system_prompt: string
          title: string
          user_prompt: string
        }
        Insert: {
          client_id?: string | null
          created_at?: string
          created_by?: string | null
          criteria: string
          id?: string
          is_active?: boolean
          source_suggestion_id?: string | null
          source_trace_id?: string | null
          system_prompt: string
          title: string
          user_prompt: string
        }
        Update: {
          client_id?: string | null
          created_at?: string
          created_by?: string | null
          criteria?: string
          id?: string
          is_active?: boolean
          source_suggestion_id?: string | null
          source_trace_id?: string | null
          system_prompt?: string
          title?: string
          user_prompt?: string
        }
        Relationships: [
          {
            foreignKeyName: "copilot_eval_cases_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      copilot_llm_traces: {
        Row: {
          capture_id: string | null
          client_id: string | null
          created_at: string
          estimated_cost_usd: number | null
          fn: string
          id: string
          input_tokens: number | null
          latency_ms: number | null
          model: string | null
          output_tokens: number | null
          response_text: string | null
          suggestion_id: string | null
          system_prompt: string | null
          user_id: string | null
          user_prompt: string | null
        }
        Insert: {
          capture_id?: string | null
          client_id?: string | null
          created_at?: string
          estimated_cost_usd?: number | null
          fn: string
          id?: string
          input_tokens?: number | null
          latency_ms?: number | null
          model?: string | null
          output_tokens?: number | null
          response_text?: string | null
          suggestion_id?: string | null
          system_prompt?: string | null
          user_id?: string | null
          user_prompt?: string | null
        }
        Update: {
          capture_id?: string | null
          client_id?: string | null
          created_at?: string
          estimated_cost_usd?: number | null
          fn?: string
          id?: string
          input_tokens?: number | null
          latency_ms?: number | null
          model?: string | null
          output_tokens?: number | null
          response_text?: string | null
          suggestion_id?: string | null
          system_prompt?: string | null
          user_id?: string | null
          user_prompt?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "copilot_llm_traces_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      copilot_prompts: {
        Row: {
          client_id: string | null
          content: string
          created_at: string
          created_by: string | null
          id: string
          is_active: boolean
          notes: string | null
          prompt_key: string
          version: number
        }
        Insert: {
          client_id?: string | null
          content: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          notes?: string | null
          prompt_key: string
          version: number
        }
        Update: {
          client_id?: string | null
          content?: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          notes?: string | null
          prompt_key?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "copilot_prompts_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      copilot_suggestions: {
        Row: {
          activity_assessment: Json | null
          activity_pipedrive_id: string | null
          capture_id: string | null
          client_id: string
          created_at: string
          deal_pipedrive_id: string | null
          final_message: string | null
          id: string
          intent: string | null
          intent_source: string | null
          intent_suggested: string | null
          next_activity: Json | null
          resolved_at: string | null
          situation_summary: string | null
          stage_id: string | null
          status: string
          suggested_message: string | null
          suggested_stage_id: string | null
          user_id: string
        }
        Insert: {
          activity_assessment?: Json | null
          activity_pipedrive_id?: string | null
          capture_id?: string | null
          client_id: string
          created_at?: string
          deal_pipedrive_id?: string | null
          final_message?: string | null
          id?: string
          intent?: string | null
          intent_source?: string | null
          intent_suggested?: string | null
          next_activity?: Json | null
          resolved_at?: string | null
          situation_summary?: string | null
          stage_id?: string | null
          status?: string
          suggested_message?: string | null
          suggested_stage_id?: string | null
          user_id: string
        }
        Update: {
          activity_assessment?: Json | null
          activity_pipedrive_id?: string | null
          capture_id?: string | null
          client_id?: string
          created_at?: string
          deal_pipedrive_id?: string | null
          final_message?: string | null
          id?: string
          intent?: string | null
          intent_source?: string | null
          intent_suggested?: string | null
          next_activity?: Json | null
          resolved_at?: string | null
          situation_summary?: string | null
          stage_id?: string | null
          status?: string
          suggested_message?: string | null
          suggested_stage_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "copilot_suggestions_capture_id_fkey"
            columns: ["capture_id"]
            isOneToOne: false
            referencedRelation: "copilot_captures"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "copilot_suggestions_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      daily_checkin_goals: {
        Row: {
          client_id: string
          created_at: string | null
          daily_target: string | null
          deleted_at: string | null
          deleted_by: string | null
          goal_name: string
          goal_type: string
          id: string
          is_active: boolean | null
          is_auto_calculated: boolean | null
          is_pipedrive_linked: string | null
          monthly_target: number | null
          parent_goal_id: string | null
          parent_std_metric: string | null
          pipedrive_activity_types: string | null
          pipedrive_metric_type: string | null
          sort_order: number | null
          updated_at: string | null
          user_id: string
        }
        Insert: {
          client_id: string
          created_at?: string | null
          daily_target?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          goal_name: string
          goal_type?: string
          id?: string
          is_active?: boolean | null
          is_auto_calculated?: boolean | null
          is_pipedrive_linked?: string | null
          monthly_target?: number | null
          parent_goal_id?: string | null
          parent_std_metric?: string | null
          pipedrive_activity_types?: string | null
          pipedrive_metric_type?: string | null
          sort_order?: number | null
          updated_at?: string | null
          user_id: string
        }
        Update: {
          client_id?: string
          created_at?: string | null
          daily_target?: string | null
          deleted_at?: string | null
          deleted_by?: string | null
          goal_name?: string
          goal_type?: string
          id?: string
          is_active?: boolean | null
          is_auto_calculated?: boolean | null
          is_pipedrive_linked?: string | null
          monthly_target?: number | null
          parent_goal_id?: string | null
          parent_std_metric?: string | null
          pipedrive_activity_types?: string | null
          pipedrive_metric_type?: string | null
          sort_order?: number | null
          updated_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "daily_checkin_goals_parent_goal_id_fkey"
            columns: ["parent_goal_id"]
            isOneToOne: false
            referencedRelation: "daily_checkin_goals"
            referencedColumns: ["id"]
          },
        ]
      }
      daily_checkin_logs: {
        Row: {
          activities_done: string | null
          activities_not_done_left_behind: string | null
          activities_not_done_rescheduled: string | null
          activities_overdue: string | null
          activities_scheduled_for_day: string | null
          checkin_at: string | null
          checkin_can_achieve: boolean | null
          checkin_observation: string | null
          checkout_at: string | null
          checkout_comments: string | null
          checkout_custom_goals_achieved: string | null
          checkout_difference_explanation: string | null
          checkout_meetings_achieved: number | null
          checkout_orders_achieved: number | null
          checkout_revenue_achieved: number | null
          client_id: string
          created_at: string | null
          custom_goals_targets: string | null
          daily_meetings_target: number | null
          daily_orders_target: number | null
          daily_revenue_target: number | null
          expected_daily_revenue: string | null
          id: string
          log_date: string
          manager_direction: string | null
          manager_question: string | null
          manager_questions_answers: string | null
          priorities: Json | null
          selected_funnel_stages: string | null
          updated_at: string | null
          user_id: string
        }
        Insert: {
          activities_done?: string | null
          activities_not_done_left_behind?: string | null
          activities_not_done_rescheduled?: string | null
          activities_overdue?: string | null
          activities_scheduled_for_day?: string | null
          checkin_at?: string | null
          checkin_can_achieve?: boolean | null
          checkin_observation?: string | null
          checkout_at?: string | null
          checkout_comments?: string | null
          checkout_custom_goals_achieved?: string | null
          checkout_difference_explanation?: string | null
          checkout_meetings_achieved?: number | null
          checkout_orders_achieved?: number | null
          checkout_revenue_achieved?: number | null
          client_id: string
          created_at?: string | null
          custom_goals_targets?: string | null
          daily_meetings_target?: number | null
          daily_orders_target?: number | null
          daily_revenue_target?: number | null
          expected_daily_revenue?: string | null
          id?: string
          log_date?: string
          manager_direction?: string | null
          manager_question?: string | null
          manager_questions_answers?: string | null
          priorities?: Json | null
          selected_funnel_stages?: string | null
          updated_at?: string | null
          user_id: string
        }
        Update: {
          activities_done?: string | null
          activities_not_done_left_behind?: string | null
          activities_not_done_rescheduled?: string | null
          activities_overdue?: string | null
          activities_scheduled_for_day?: string | null
          checkin_at?: string | null
          checkin_can_achieve?: boolean | null
          checkin_observation?: string | null
          checkout_at?: string | null
          checkout_comments?: string | null
          checkout_custom_goals_achieved?: string | null
          checkout_difference_explanation?: string | null
          checkout_meetings_achieved?: number | null
          checkout_orders_achieved?: number | null
          checkout_revenue_achieved?: number | null
          client_id?: string
          created_at?: string | null
          custom_goals_targets?: string | null
          daily_meetings_target?: number | null
          daily_orders_target?: number | null
          daily_revenue_target?: number | null
          expected_daily_revenue?: string | null
          id?: string
          log_date?: string
          manager_direction?: string | null
          manager_question?: string | null
          manager_questions_answers?: string | null
          priorities?: Json | null
          selected_funnel_stages?: string | null
          updated_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "daily_checkin_logs_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      daily_checkin_settings: {
        Row: {
          checkin_enabled: string | null
          checkin_time: string
          checkout_time: string
          client_id: string
          created_at: string | null
          id: string
          manager_direction: string | null
          manager_question: string | null
          manager_questions: string | null
          override_daily_meetings: string | null
          override_daily_orders: string | null
          override_daily_revenue: string | null
          sales_function: string | null
          timezone: string
          updated_at: string | null
          use_auto_calculated_meetings: string | null
          use_auto_calculated_orders: string | null
          use_auto_calculated_revenue: string | null
          user_id: string
        }
        Insert: {
          checkin_enabled?: string | null
          checkin_time?: string
          checkout_time?: string
          client_id: string
          created_at?: string | null
          id?: string
          manager_direction?: string | null
          manager_question?: string | null
          manager_questions?: string | null
          override_daily_meetings?: string | null
          override_daily_orders?: string | null
          override_daily_revenue?: string | null
          sales_function?: string | null
          timezone?: string
          updated_at?: string | null
          use_auto_calculated_meetings?: string | null
          use_auto_calculated_orders?: string | null
          use_auto_calculated_revenue?: string | null
          user_id: string
        }
        Update: {
          checkin_enabled?: string | null
          checkin_time?: string
          checkout_time?: string
          client_id?: string
          created_at?: string | null
          id?: string
          manager_direction?: string | null
          manager_question?: string | null
          manager_questions?: string | null
          override_daily_meetings?: string | null
          override_daily_orders?: string | null
          override_daily_revenue?: string | null
          sales_function?: string | null
          timezone?: string
          updated_at?: string | null
          use_auto_calculated_meetings?: string | null
          use_auto_calculated_orders?: string | null
          use_auto_calculated_revenue?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "daily_checkin_settings_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      deal_activity_custom_copies: {
        Row: {
          activity_id: string
          created_at: string | null
          custom_copy: string
          custom_subject: string | null
          deal_id: string
          id: string
          updated_at: string | null
        }
        Insert: {
          activity_id: string
          created_at?: string | null
          custom_copy: string
          custom_subject?: string | null
          deal_id: string
          id?: string
          updated_at?: string | null
        }
        Update: {
          activity_id?: string
          created_at?: string | null
          custom_copy?: string
          custom_subject?: string | null
          deal_id?: string
          id?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      deal_cadence_progress: {
        Row: {
          cadence_flow_id: string
          created_at: string | null
          current_step_id: string | null
          deal_id: string
          id: string
          is_active: boolean | null
          last_step_completed_at: string | null
          started_at: string | null
          updated_at: string | null
        }
        Insert: {
          cadence_flow_id: string
          created_at?: string | null
          current_step_id?: string | null
          deal_id: string
          id?: string
          is_active?: boolean | null
          last_step_completed_at?: string | null
          started_at?: string | null
          updated_at?: string | null
        }
        Update: {
          cadence_flow_id?: string
          created_at?: string | null
          current_step_id?: string | null
          deal_id?: string
          id?: string
          is_active?: boolean | null
          last_step_completed_at?: string | null
          started_at?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      developer_checkin_tasks: {
        Row: {
          client_id: string
          created_at: string | null
          description: string | null
          end_time: string | null
          id: string
          is_active: boolean
          sort_order: number
          start_time: string | null
          title: string
          updated_at: string | null
          user_id: string
        }
        Insert: {
          client_id: string
          created_at?: string | null
          description?: string | null
          end_time?: string | null
          id?: string
          is_active?: boolean
          sort_order?: number
          start_time?: string | null
          title: string
          updated_at?: string | null
          user_id: string
        }
        Update: {
          client_id?: string
          created_at?: string | null
          description?: string | null
          end_time?: string | null
          id?: string
          is_active?: boolean
          sort_order?: number
          start_time?: string | null
          title?: string
          updated_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      developer_metric_entries: {
        Row: {
          created_at: string
          id: string
          log_date: string
          metric_id: string
          target: number | null
          updated_at: string
          user_id: string
          value: number | null
        }
        Insert: {
          created_at?: string
          id?: string
          log_date: string
          metric_id: string
          target?: number | null
          updated_at?: string
          user_id: string
          value?: number | null
        }
        Update: {
          created_at?: string
          id?: string
          log_date?: string
          metric_id?: string
          target?: number | null
          updated_at?: string
          user_id?: string
          value?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "developer_metric_entries_metric_id_fkey"
            columns: ["metric_id"]
            isOneToOne: false
            referencedRelation: "developer_metrics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "developer_metric_entries_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      developer_metrics: {
        Row: {
          created_at: string
          daily_target: number | null
          id: string
          is_active: boolean
          metric_source: string | null
          name: string | null
          sort_order: number
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          daily_target?: number | null
          id?: string
          is_active?: boolean
          metric_source?: string | null
          name?: string | null
          sort_order?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          daily_target?: number | null
          id?: string
          is_active?: boolean
          metric_source?: string | null
          name?: string | null
          sort_order?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "developer_metrics_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      diagnostic_sessions: {
        Row: {
          client_name: string
          created_at: string
          data: Json
          id: string
          last_field: string | null
          last_field_at: string | null
          respondent_name: string
          updated_at: string
          website_url: string | null
        }
        Insert: {
          client_name: string
          created_at?: string
          data?: Json
          id?: string
          last_field?: string | null
          last_field_at?: string | null
          respondent_name: string
          updated_at?: string
          website_url?: string | null
        }
        Update: {
          client_name?: string
          created_at?: string
          data?: Json
          id?: string
          last_field?: string | null
          last_field_at?: string | null
          respondent_name?: string
          updated_at?: string
          website_url?: string | null
        }
        Relationships: []
      }
      document_requirements: {
        Row: {
          created_at: string | null
          document_type: string
          entity_type: string
          frequency: string
          id: string
          is_active: boolean | null
        }
        Insert: {
          created_at?: string | null
          document_type: string
          entity_type: string
          frequency: string
          id?: string
          is_active?: boolean | null
        }
        Update: {
          created_at?: string | null
          document_type?: string
          entity_type?: string
          frequency?: string
          id?: string
          is_active?: boolean | null
        }
        Relationships: []
      }
      financial_documents: {
        Row: {
          client_id: string | null
          created_at: string
          created_by: string | null
          description: string | null
          file_path: string
          file_size: number | null
          file_type: string | null
          id: string
          name: string
          reference_month: string | null
          type: string
          updated_at: string
          user_id: string | null
        }
        Insert: {
          client_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          file_path: string
          file_size?: number | null
          file_type?: string | null
          id?: string
          name: string
          reference_month?: string | null
          type: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          client_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          file_path?: string
          file_size?: number | null
          file_type?: string | null
          id?: string
          name?: string
          reference_month?: string | null
          type?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: []
      }
      financial_transactions: {
        Row: {
          actual_date: string | null
          amount: number
          category: string
          client_id: string | null
          created_at: string
          created_by: string | null
          description: string
          expected_date: string
          id: string
          notes: string | null
          recurrence: string
          status: string
          type: string
          updated_at: string
          user_id: string | null
        }
        Insert: {
          actual_date?: string | null
          amount: number
          category: string
          client_id?: string | null
          created_at?: string
          created_by?: string | null
          description: string
          expected_date: string
          id?: string
          notes?: string | null
          recurrence?: string
          status?: string
          type: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          actual_date?: string | null
          amount?: number
          category?: string
          client_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string
          expected_date?: string
          id?: string
          notes?: string | null
          recurrence?: string
          status?: string
          type?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: []
      }
      funnel_activities: {
        Row: {
          activity: string | null
          client_id: string
          created_at: string | null
          daily_target: number | null
          done: boolean
          due_date: string | null
          id: string
          kind: string
          pipeline_pipedrive_id: string | null
          responsible: string | null
          responsible_user_id: string | null
          sort_order: number
          target_metric: string | null
          updated_at: string | null
        }
        Insert: {
          activity?: string | null
          client_id: string
          created_at?: string | null
          daily_target?: number | null
          done?: boolean
          due_date?: string | null
          id?: string
          kind?: string
          pipeline_pipedrive_id?: string | null
          responsible?: string | null
          responsible_user_id?: string | null
          sort_order?: number
          target_metric?: string | null
          updated_at?: string | null
        }
        Update: {
          activity?: string | null
          client_id?: string
          created_at?: string | null
          daily_target?: number | null
          done?: boolean
          due_date?: string | null
          id?: string
          kind?: string
          pipeline_pipedrive_id?: string | null
          responsible?: string | null
          responsible_user_id?: string | null
          sort_order?: number
          target_metric?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "funnel_activities_responsible_user_id_fkey"
            columns: ["responsible_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      funnel_channels: {
        Row: {
          actual_revenue: number | null
          actual_sales: number | null
          channel_name: string
          created_at: string | null
          id: string
          mix_percentage: number | null
          planning_id: string
          target_aov: number | null
          target_revenue: number | null
          target_sales: number | null
          updated_at: string | null
        }
        Insert: {
          actual_revenue?: number | null
          actual_sales?: number | null
          channel_name: string
          created_at?: string | null
          id?: string
          mix_percentage?: number | null
          planning_id: string
          target_aov?: number | null
          target_revenue?: number | null
          target_sales?: number | null
          updated_at?: string | null
        }
        Update: {
          actual_revenue?: number | null
          actual_sales?: number | null
          channel_name?: string
          created_at?: string | null
          id?: string
          mix_percentage?: number | null
          planning_id?: string
          target_aov?: number | null
          target_revenue?: number | null
          target_sales?: number | null
          updated_at?: string | null
        }
        Relationships: []
      }
      funnel_revenue_targets: {
        Row: {
          actual_orders: number | null
          actual_revenue: number | null
          created_at: string | null
          id: string
          mix_percentage: number | null
          pipeline_id: string
          pipeline_name: string | null
          planning_id: string
          target_orders: number | null
          target_revenue: number | null
          updated_at: string | null
        }
        Insert: {
          actual_orders?: number | null
          actual_revenue?: number | null
          created_at?: string | null
          id?: string
          mix_percentage?: number | null
          pipeline_id: string
          pipeline_name?: string | null
          planning_id: string
          target_orders?: number | null
          target_revenue?: number | null
          updated_at?: string | null
        }
        Update: {
          actual_orders?: number | null
          actual_revenue?: number | null
          created_at?: string | null
          id?: string
          mix_percentage?: number | null
          pipeline_id?: string
          pipeline_name?: string | null
          planning_id?: string
          target_orders?: number | null
          target_revenue?: number | null
          updated_at?: string | null
        }
        Relationships: []
      }
      funnel_stages: {
        Row: {
          actual_volume: number | null
          created_at: string | null
          current_conversion_rate: number | null
          id: string
          is_wallet_pipeline: string | null
          pipedrive_stage_id: string | null
          pipeline_id: string | null
          pipeline_name: string | null
          planning_id: string
          required_volume: number | null
          stage_name: string
          stage_order: number
          stage_revenue: string | null
          target_conversion_rate: number | null
          updated_at: string | null
        }
        Insert: {
          actual_volume?: number | null
          created_at?: string | null
          current_conversion_rate?: number | null
          id?: string
          is_wallet_pipeline?: string | null
          pipedrive_stage_id?: string | null
          pipeline_id?: string | null
          pipeline_name?: string | null
          planning_id: string
          required_volume?: number | null
          stage_name: string
          stage_order: number
          stage_revenue?: string | null
          target_conversion_rate?: number | null
          updated_at?: string | null
        }
        Update: {
          actual_volume?: number | null
          created_at?: string | null
          current_conversion_rate?: number | null
          id?: string
          is_wallet_pipeline?: string | null
          pipedrive_stage_id?: string | null
          pipeline_id?: string | null
          pipeline_name?: string | null
          planning_id?: string
          required_volume?: number | null
          stage_name?: string
          stage_order?: number
          stage_revenue?: string | null
          target_conversion_rate?: number | null
          updated_at?: string | null
        }
        Relationships: []
      }
      goal_change_log: {
        Row: {
          changed_at: string
          changed_by: string | null
          client_id: string | null
          field: string
          goal_id: string
          id: string
          new_value: number | null
          old_value: number | null
          reason: string | null
          user_id: string | null
        }
        Insert: {
          changed_at?: string
          changed_by?: string | null
          client_id?: string | null
          field: string
          goal_id: string
          id?: string
          new_value?: number | null
          old_value?: number | null
          reason?: string | null
          user_id?: string | null
        }
        Update: {
          changed_at?: string
          changed_by?: string | null
          client_id?: string | null
          field?: string
          goal_id?: string
          id?: string
          new_value?: number | null
          old_value?: number | null
          reason?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      google_calendar_tokens: {
        Row: {
          access_token: string
          calendar_email: string | null
          calendar_id: string | null
          created_at: string
          id: string
          refresh_token: string
          scopes: string | null
          token_expires_at: string
          updated_at: string
          user_id: string
        }
        Insert: {
          access_token: string
          calendar_email?: string | null
          calendar_id?: string | null
          created_at?: string
          id?: string
          refresh_token: string
          scopes?: string | null
          token_expires_at: string
          updated_at?: string
          user_id: string
        }
        Update: {
          access_token?: string
          calendar_email?: string | null
          calendar_id?: string | null
          created_at?: string
          id?: string
          refresh_token?: string
          scopes?: string | null
          token_expires_at?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      impediments: {
        Row: {
          client_id: string
          created_at: string | null
          created_by: string | null
          description: string
          due_date: string | null
          id: string
          opened_at: string
          owner_name: string
          owner_user_id: string | null
          resolution_note: string | null
          resolved_at: string | null
          resolved_by: string | null
          updated_at: string | null
          user_id: string
        }
        Insert: {
          client_id: string
          created_at?: string | null
          created_by?: string | null
          description: string
          due_date?: string | null
          id?: string
          opened_at?: string
          owner_name: string
          owner_user_id?: string | null
          resolution_note?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          updated_at?: string | null
          user_id: string
        }
        Update: {
          client_id?: string
          created_at?: string | null
          created_by?: string | null
          description?: string
          due_date?: string | null
          id?: string
          opened_at?: string
          owner_name?: string
          owner_user_id?: string | null
          resolution_note?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          updated_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "impediments_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      improvement_agreements: {
        Row: {
          baseline_value: number | null
          client_id: string
          created_at: string
          created_by: string | null
          due_date: string | null
          goal_value: number | null
          id: string
          owner: string | null
          progress_notes: string | null
          sort_order: number
          status: string
          target_metric: string | null
          title: string
          unit: string | null
          updated_at: string
        }
        Insert: {
          baseline_value?: number | null
          client_id: string
          created_at?: string
          created_by?: string | null
          due_date?: string | null
          goal_value?: number | null
          id?: string
          owner?: string | null
          progress_notes?: string | null
          sort_order?: number
          status?: string
          target_metric?: string | null
          title: string
          unit?: string | null
          updated_at?: string
        }
        Update: {
          baseline_value?: number | null
          client_id?: string
          created_at?: string
          created_by?: string | null
          due_date?: string | null
          goal_value?: number | null
          id?: string
          owner?: string | null
          progress_notes?: string | null
          sort_order?: number
          status?: string
          target_metric?: string | null
          title?: string
          unit?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "improvement_agreements_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      kpis: {
        Row: {
          created_at: string | null
          current_value: number | null
          description: string | null
          formula: string | null
          id: string
          name: string
          planning_id: string
          target_value: number | null
          unit: string | null
          updated_at: string | null
        }
        Insert: {
          created_at?: string | null
          current_value?: number | null
          description?: string | null
          formula?: string | null
          id?: string
          name: string
          planning_id: string
          target_value?: number | null
          unit?: string | null
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          current_value?: number | null
          description?: string | null
          formula?: string | null
          id?: string
          name?: string
          planning_id?: string
          target_value?: number | null
          unit?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      manager_expectations: {
        Row: {
          client_id: string
          created_at: string | null
          from_user_id: string
          id: string
          is_active: boolean | null
          message: string
          period_end: string | null
          period_start: string | null
          to_user_id: string
        }
        Insert: {
          client_id: string
          created_at?: string | null
          from_user_id: string
          id?: string
          is_active?: boolean | null
          message: string
          period_end?: string | null
          period_start?: string | null
          to_user_id: string
        }
        Update: {
          client_id?: string
          created_at?: string | null
          from_user_id?: string
          id?: string
          is_active?: boolean | null
          message?: string
          period_end?: string | null
          period_start?: string | null
          to_user_id?: string
        }
        Relationships: []
      }
      meeting_action_items: {
        Row: {
          client_id: string
          created_at: string | null
          created_task_id: string | null
          description: string | null
          id: string
          note_id: string
          status: string
          suggested_assignee: string | null
          suggested_due_date: string | null
          suggested_priority: string
          title: string
          updated_at: string | null
        }
        Insert: {
          client_id: string
          created_at?: string | null
          created_task_id?: string | null
          description?: string | null
          id?: string
          note_id: string
          status?: string
          suggested_assignee?: string | null
          suggested_due_date?: string | null
          suggested_priority?: string
          title: string
          updated_at?: string | null
        }
        Update: {
          client_id?: string
          created_at?: string | null
          created_task_id?: string | null
          description?: string | null
          id?: string
          note_id?: string
          status?: string
          suggested_assignee?: string | null
          suggested_due_date?: string | null
          suggested_priority?: string
          title?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "meeting_action_items_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meeting_action_items_created_task_id_fkey"
            columns: ["created_task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meeting_action_items_note_id_fkey"
            columns: ["note_id"]
            isOneToOne: false
            referencedRelation: "meeting_notes"
            referencedColumns: ["id"]
          },
        ]
      }
      meeting_notes: {
        Row: {
          client_id: string
          client_summary: string | null
          client_visible: boolean
          created_at: string | null
          created_by: string | null
          drive_file_id: string | null
          guest_company: string | null
          id: string
          meeting_id: string | null
          occurred_at: string | null
          raw_text: string
          recording_url: string | null
          source: Database["public"]["Enums"]["meeting_note_source"]
          status: string
          summary: string | null
          title: string | null
          updated_at: string | null
        }
        Insert: {
          client_id: string
          client_summary?: string | null
          client_visible?: boolean
          created_at?: string | null
          created_by?: string | null
          drive_file_id?: string | null
          guest_company?: string | null
          id?: string
          meeting_id?: string | null
          occurred_at?: string | null
          raw_text: string
          recording_url?: string | null
          source?: Database["public"]["Enums"]["meeting_note_source"]
          status?: string
          summary?: string | null
          title?: string | null
          updated_at?: string | null
        }
        Update: {
          client_id?: string
          client_summary?: string | null
          client_visible?: boolean
          created_at?: string | null
          created_by?: string | null
          drive_file_id?: string | null
          guest_company?: string | null
          id?: string
          meeting_id?: string | null
          occurred_at?: string | null
          raw_text?: string
          recording_url?: string | null
          source?: Database["public"]["Enums"]["meeting_note_source"]
          status?: string
          summary?: string | null
          title?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "meeting_notes_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meeting_notes_meeting_id_fkey"
            columns: ["meeting_id"]
            isOneToOne: false
            referencedRelation: "meetings"
            referencedColumns: ["id"]
          },
        ]
      }
      meeting_status_logs: {
        Row: {
          changed_by_user_id: string | null
          created_at: string
          id: string
          meeting_id: string
          new_status: string
          previous_status: string | null
          reason: string | null
        }
        Insert: {
          changed_by_user_id?: string | null
          created_at?: string
          id?: string
          meeting_id: string
          new_status: string
          previous_status?: string | null
          reason?: string | null
        }
        Update: {
          changed_by_user_id?: string | null
          created_at?: string
          id?: string
          meeting_id?: string
          new_status?: string
          previous_status?: string | null
          reason?: string | null
        }
        Relationships: []
      }
      meetings: {
        Row: {
          additional_guests: string | null
          client_id: string | null
          closing_sales_rep_id: string | null
          created_at: string
          duration_minutes: number | null
          funnel_tag: string | null
          google_event_id: string | null
          google_event_id_rep: string | null
          guest_company: string
          guest_email: string
          guest_name: string
          id: string
          no_offer_reason: string | null
          notes: string | null
          performer_user_id: string
          pipedrive_activity_id: string | null
          pipedrive_deal_id: string | null
          resulted_in_sale: string | null
          sale_commission_amount: string | null
          sale_recorded_at: string | null
          sale_recorded_by: string | null
          scheduled_at: string
          scheduled_by_user_id: string
          status: string
          timezone: string | null
          updated_at: string
        }
        Insert: {
          additional_guests?: string | null
          client_id?: string | null
          closing_sales_rep_id?: string | null
          created_at?: string
          duration_minutes?: number | null
          funnel_tag?: string | null
          google_event_id?: string | null
          google_event_id_rep?: string | null
          guest_company: string
          guest_email: string
          guest_name: string
          id?: string
          no_offer_reason?: string | null
          notes?: string | null
          performer_user_id: string
          pipedrive_activity_id?: string | null
          pipedrive_deal_id?: string | null
          resulted_in_sale?: string | null
          sale_commission_amount?: string | null
          sale_recorded_at?: string | null
          sale_recorded_by?: string | null
          scheduled_at: string
          scheduled_by_user_id: string
          status?: string
          timezone?: string | null
          updated_at?: string
        }
        Update: {
          additional_guests?: string | null
          client_id?: string | null
          closing_sales_rep_id?: string | null
          created_at?: string
          duration_minutes?: number | null
          funnel_tag?: string | null
          google_event_id?: string | null
          google_event_id_rep?: string | null
          guest_company?: string
          guest_email?: string
          guest_name?: string
          id?: string
          no_offer_reason?: string | null
          notes?: string | null
          performer_user_id?: string
          pipedrive_activity_id?: string | null
          pipedrive_deal_id?: string | null
          resulted_in_sale?: string | null
          sale_commission_amount?: string | null
          sale_recorded_at?: string | null
          sale_recorded_by?: string | null
          scheduled_at?: string
          scheduled_by_user_id?: string
          status?: string
          timezone?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      monthly_decisions: {
        Row: {
          created_at: string | null
          decision: string | null
          id: string
          implications: string | null
          planning_id: string
          recommendation: string | null
          sort_order: number
          updated_at: string | null
        }
        Insert: {
          created_at?: string | null
          decision?: string | null
          id?: string
          implications?: string | null
          planning_id: string
          recommendation?: string | null
          sort_order?: number
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          decision?: string | null
          id?: string
          implications?: string | null
          planning_id?: string
          recommendation?: string | null
          sort_order?: number
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "monthly_decisions_planning_id_fkey"
            columns: ["planning_id"]
            isOneToOne: false
            referencedRelation: "monthly_planning"
            referencedColumns: ["id"]
          },
        ]
      }
      monthly_planning: {
        Row: {
          aov_target: number | null
          business_days_in_month: string | null
          churn_risk: string | null
          client_id: string
          competitive_signal: string | null
          created_at: string | null
          customer_lifetime_months: number | null
          daily_revenue_target: number | null
          executive_summary: string | null
          expansion_opportunity: string | null
          expected_prospects: number | null
          expected_prospects_new: number | null
          expected_prospects_reprospect_cold: number | null
          expected_prospects_reprospect_hot: number | null
          five_whys: string | null
          floor_daily_orders: string | null
          floor_daily_revenue: string | null
          floor_weekly_orders: string | null
          floor_weekly_revenue: string | null
          id: string
          lag_focus_weeks: number | null
          lag_leading_weeks: number | null
          lag_revenue_weeks: number | null
          lag_time_days: number | null
          lessons_learned: string | null
          main_objective: string | null
          manager_id: string | null
          meetings_diff_reason: string | null
          meetings_target: number | null
          month: number
          no_offer_reason: string | null
          offer_loss_reason: string | null
          orders_target: number | null
          pipeline_coverage_target: number | null
          playbook_changes: string | null
          prospects_diff_reason: string | null
          revenue_target: number | null
          squad_attention: string | null
          strategist_notes: string | null
          strategy_description: string | null
          task_delay_reason: string | null
          updated_at: string | null
          what_didnt_work: string | null
          what_worked: string | null
          year: number
        }
        Insert: {
          aov_target?: number | null
          business_days_in_month?: string | null
          churn_risk?: string | null
          client_id: string
          competitive_signal?: string | null
          created_at?: string | null
          customer_lifetime_months?: number | null
          daily_revenue_target?: number | null
          executive_summary?: string | null
          expansion_opportunity?: string | null
          expected_prospects?: number | null
          expected_prospects_new?: number | null
          expected_prospects_reprospect_cold?: number | null
          expected_prospects_reprospect_hot?: number | null
          five_whys?: string | null
          floor_daily_orders?: string | null
          floor_daily_revenue?: string | null
          floor_weekly_orders?: string | null
          floor_weekly_revenue?: string | null
          id?: string
          lag_focus_weeks?: number | null
          lag_leading_weeks?: number | null
          lag_revenue_weeks?: number | null
          lag_time_days?: number | null
          lessons_learned?: string | null
          main_objective?: string | null
          manager_id?: string | null
          meetings_diff_reason?: string | null
          meetings_target?: number | null
          month: number
          no_offer_reason?: string | null
          offer_loss_reason?: string | null
          orders_target?: number | null
          pipeline_coverage_target?: number | null
          playbook_changes?: string | null
          prospects_diff_reason?: string | null
          revenue_target?: number | null
          squad_attention?: string | null
          strategist_notes?: string | null
          strategy_description?: string | null
          task_delay_reason?: string | null
          updated_at?: string | null
          what_didnt_work?: string | null
          what_worked?: string | null
          year: number
        }
        Update: {
          aov_target?: number | null
          business_days_in_month?: string | null
          churn_risk?: string | null
          client_id?: string
          competitive_signal?: string | null
          created_at?: string | null
          customer_lifetime_months?: number | null
          daily_revenue_target?: number | null
          executive_summary?: string | null
          expansion_opportunity?: string | null
          expected_prospects?: number | null
          expected_prospects_new?: number | null
          expected_prospects_reprospect_cold?: number | null
          expected_prospects_reprospect_hot?: number | null
          five_whys?: string | null
          floor_daily_orders?: string | null
          floor_daily_revenue?: string | null
          floor_weekly_orders?: string | null
          floor_weekly_revenue?: string | null
          id?: string
          lag_focus_weeks?: number | null
          lag_leading_weeks?: number | null
          lag_revenue_weeks?: number | null
          lag_time_days?: number | null
          lessons_learned?: string | null
          main_objective?: string | null
          manager_id?: string | null
          meetings_diff_reason?: string | null
          meetings_target?: number | null
          month?: number
          no_offer_reason?: string | null
          offer_loss_reason?: string | null
          orders_target?: number | null
          pipeline_coverage_target?: number | null
          playbook_changes?: string | null
          prospects_diff_reason?: string | null
          revenue_target?: number | null
          squad_attention?: string | null
          strategist_notes?: string | null
          strategy_description?: string | null
          task_delay_reason?: string | null
          updated_at?: string | null
          what_didnt_work?: string | null
          what_worked?: string | null
          year?: number
        }
        Relationships: []
      }
      monthly_plays: {
        Row: {
          created_at: string | null
          id: string
          lag_weeks: number | null
          metric_moved: string | null
          planning_id: string
          play: string | null
          sort_order: number
          updated_at: string | null
        }
        Insert: {
          created_at?: string | null
          id?: string
          lag_weeks?: number | null
          metric_moved?: string | null
          planning_id: string
          play?: string | null
          sort_order?: number
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          id?: string
          lag_weeks?: number | null
          metric_moved?: string | null
          planning_id?: string
          play?: string | null
          sort_order?: number
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "monthly_plays_planning_id_fkey"
            columns: ["planning_id"]
            isOneToOne: false
            referencedRelation: "monthly_planning"
            referencedColumns: ["id"]
          },
        ]
      }
      note_categories: {
        Row: {
          created_at: string | null
          id: string
          is_active: boolean
          name: string
          sort_order: number | null
        }
        Insert: {
          created_at?: string | null
          id?: string
          is_active?: boolean
          name: string
          sort_order?: number | null
        }
        Update: {
          created_at?: string | null
          id?: string
          is_active?: boolean
          name?: string
          sort_order?: number | null
        }
        Relationships: []
      }
      notifications: {
        Row: {
          created_at: string
          data: Json | null
          id: string
          is_read: boolean
          message: string | null
          reference_id: string | null
          reference_type: string | null
          title: string
          type: string
          user_id: string
        }
        Insert: {
          created_at?: string
          data?: Json | null
          id?: string
          is_read?: boolean
          message?: string | null
          reference_id?: string | null
          reference_type?: string | null
          title: string
          type?: string
          user_id: string
        }
        Update: {
          created_at?: string
          data?: Json | null
          id?: string
          is_read?: boolean
          message?: string | null
          reference_id?: string | null
          reference_type?: string | null
          title?: string
          type?: string
          user_id?: string
        }
        Relationships: []
      }
      one_on_one_requests: {
        Row: {
          auto_created: boolean
          client_id: string
          created_at: string | null
          created_by: string | null
          id: string
          reason: string
          request_date: string
          resolved_at: string | null
          status: string
          status_color: string
          user_id: string
        }
        Insert: {
          auto_created?: boolean
          client_id: string
          created_at?: string | null
          created_by?: string | null
          id?: string
          reason: string
          request_date?: string
          resolved_at?: string | null
          status?: string
          status_color: string
          user_id: string
        }
        Update: {
          auto_created?: boolean
          client_id?: string
          created_at?: string | null
          created_by?: string | null
          id?: string
          reason?: string
          request_date?: string
          resolved_at?: string | null
          status?: string
          status_color?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "one_on_one_requests_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      password_reset_tokens: {
        Row: {
          created_at: string | null
          email: string
          expires_at: string
          id: string
          token: string
          used_at: string | null
          user_id: string
        }
        Insert: {
          created_at?: string | null
          email: string
          expires_at: string
          id?: string
          token: string
          used_at?: string | null
          user_id: string
        }
        Update: {
          created_at?: string | null
          email?: string
          expires_at?: string
          id?: string
          token?: string
          used_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      payment_receipt_acks: {
        Row: {
          acknowledged_at: string
          document_id: string
          id: string
          profile_id: string
        }
        Insert: {
          acknowledged_at?: string
          document_id: string
          id?: string
          profile_id: string
        }
        Update: {
          acknowledged_at?: string
          document_id?: string
          id?: string
          profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_receipt_acks_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "financial_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payment_receipt_acks_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      pdi_action_items: {
        Row: {
          action_description: string
          completed_at: string | null
          created_at: string | null
          development_point_id: string
          due_date: string | null
          id: string
          is_completed: boolean | null
        }
        Insert: {
          action_description: string
          completed_at?: string | null
          created_at?: string | null
          development_point_id: string
          due_date?: string | null
          id?: string
          is_completed?: boolean | null
        }
        Update: {
          action_description?: string
          completed_at?: string | null
          created_at?: string | null
          development_point_id?: string
          due_date?: string | null
          id?: string
          is_completed?: boolean | null
        }
        Relationships: []
      }
      pdi_ai_insights: {
        Row: {
          content: string
          data_period_end: string | null
          data_period_start: string | null
          generated_at: string | null
          id: string
          insight_type: string
          pdi_id: string
        }
        Insert: {
          content: string
          data_period_end?: string | null
          data_period_start?: string | null
          generated_at?: string | null
          id?: string
          insight_type: string
          pdi_id: string
        }
        Update: {
          content?: string
          data_period_end?: string | null
          data_period_start?: string | null
          generated_at?: string | null
          id?: string
          insight_type?: string
          pdi_id?: string
        }
        Relationships: []
      }
      pdi_development_points: {
        Row: {
          category: string | null
          completion_date: string | null
          created_at: string | null
          description: string | null
          id: string
          notes: string | null
          pdi_id: string
          priority: number | null
          status: string | null
          target_date: string | null
          title: string
          updated_at: string | null
        }
        Insert: {
          category?: string | null
          completion_date?: string | null
          created_at?: string | null
          description?: string | null
          id?: string
          notes?: string | null
          pdi_id: string
          priority?: number | null
          status?: string | null
          target_date?: string | null
          title: string
          updated_at?: string | null
        }
        Update: {
          category?: string | null
          completion_date?: string | null
          created_at?: string | null
          description?: string | null
          id?: string
          notes?: string | null
          pdi_id?: string
          priority?: number | null
          status?: string | null
          target_date?: string | null
          title?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      pdi_manager_feedback: {
        Row: {
          author_id: string
          created_at: string | null
          feedback_content: string
          id: string
          is_private: string | null
          pdi_id: string
          updated_at: string | null
        }
        Insert: {
          author_id: string
          created_at?: string | null
          feedback_content: string
          id?: string
          is_private?: string | null
          pdi_id: string
          updated_at?: string | null
        }
        Update: {
          author_id?: string
          created_at?: string | null
          feedback_content?: string
          id?: string
          is_private?: string | null
          pdi_id?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      pdi_one_on_one_meetings: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          meeting_date: string
          next_steps: string | null
          notes: string | null
          pdi_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          meeting_date: string
          next_steps?: string | null
          notes?: string | null
          pdi_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          meeting_date?: string
          next_steps?: string | null
          notes?: string | null
          pdi_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      pending_invites: {
        Row: {
          accepted_at: string | null
          created_at: string | null
          email: string
          full_name: string | null
          id: string
          intended_role: Database["public"]["Enums"]["app_role"]
          invite_link: string | null
          invited_by: string | null
        }
        Insert: {
          accepted_at?: string | null
          created_at?: string | null
          email: string
          full_name?: string | null
          id?: string
          intended_role: Database["public"]["Enums"]["app_role"]
          invite_link?: string | null
          invited_by?: string | null
        }
        Update: {
          accepted_at?: string | null
          created_at?: string | null
          email?: string
          full_name?: string | null
          id?: string
          intended_role?: Database["public"]["Enums"]["app_role"]
          invite_link?: string | null
          invited_by?: string | null
        }
        Relationships: []
      }
      personnel_client_allocations: {
        Row: {
          allocation_percent: number
          client_id: string
          created_at: string
          created_by: string | null
          effective_from: string
          id: string
          notes: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          allocation_percent?: number
          client_id: string
          created_at?: string
          created_by?: string | null
          effective_from?: string
          id?: string
          notes?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          allocation_percent?: number
          client_id?: string
          created_at?: string
          created_by?: string | null
          effective_from?: string
          id?: string
          notes?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "personnel_client_allocations_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personnel_client_allocations_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personnel_client_allocations_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      personnel_costs: {
        Row: {
          benefits: number
          created_at: string
          created_by: string | null
          effective_from: string
          fixed_salary: number
          id: string
          notes: string | null
          other_fixed_costs: number
          updated_at: string
          user_id: string
        }
        Insert: {
          benefits?: number
          created_at?: string
          created_by?: string | null
          effective_from?: string
          fixed_salary?: number
          id?: string
          notes?: string | null
          other_fixed_costs?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          benefits?: number
          created_at?: string
          created_by?: string | null
          effective_from?: string
          fixed_salary?: number
          id?: string
          notes?: string | null
          other_fixed_costs?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      pipedrive_activities: {
        Row: {
          active_flag: boolean | null
          attendees: Json | null
          busy_flag: boolean | null
          client_id: string
          created_at: string | null
          deal_pipedrive_id: string | null
          done: boolean | null
          due_date: string | null
          due_time: string | null
          duration: string | null
          id: string
          location: string | null
          marked_as_done_time: string | null
          note: string | null
          org_pipedrive_id: string | null
          owner_email: string | null
          owner_id: string | null
          participants: Json | null
          person_pipedrive_id: string | null
          pipedrive_add_time: string | null
          pipedrive_id: string
          pipedrive_update_time: string | null
          public_description: string | null
          raw: Json | null
          subject: string | null
          type: string | null
          updated_at: string | null
        }
        Insert: {
          active_flag?: boolean | null
          attendees?: Json | null
          busy_flag?: boolean | null
          client_id: string
          created_at?: string | null
          deal_pipedrive_id?: string | null
          done?: boolean | null
          due_date?: string | null
          due_time?: string | null
          duration?: string | null
          id?: string
          location?: string | null
          marked_as_done_time?: string | null
          note?: string | null
          org_pipedrive_id?: string | null
          owner_email?: string | null
          owner_id?: string | null
          participants?: Json | null
          person_pipedrive_id?: string | null
          pipedrive_add_time?: string | null
          pipedrive_id: string
          pipedrive_update_time?: string | null
          public_description?: string | null
          raw?: Json | null
          subject?: string | null
          type?: string | null
          updated_at?: string | null
        }
        Update: {
          active_flag?: boolean | null
          attendees?: Json | null
          busy_flag?: boolean | null
          client_id?: string
          created_at?: string | null
          deal_pipedrive_id?: string | null
          done?: boolean | null
          due_date?: string | null
          due_time?: string | null
          duration?: string | null
          id?: string
          location?: string | null
          marked_as_done_time?: string | null
          note?: string | null
          org_pipedrive_id?: string | null
          owner_email?: string | null
          owner_id?: string | null
          participants?: Json | null
          person_pipedrive_id?: string | null
          pipedrive_add_time?: string | null
          pipedrive_id?: string
          pipedrive_update_time?: string | null
          public_description?: string | null
          raw?: Json | null
          subject?: string | null
          type?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      pipedrive_deal_labels: {
        Row: {
          active_flag: boolean | null
          client_id: string
          color: string | null
          created_at: string | null
          id: string
          name: string
          pipedrive_id: string
          updated_at: string | null
        }
        Insert: {
          active_flag?: boolean | null
          client_id: string
          color?: string | null
          created_at?: string | null
          id?: string
          name: string
          pipedrive_id: string
          updated_at?: string | null
        }
        Update: {
          active_flag?: boolean | null
          client_id?: string
          color?: string | null
          created_at?: string | null
          id?: string
          name?: string
          pipedrive_id?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pipedrive_deal_labels_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      pipedrive_deals: {
        Row: {
          amount: number | null
          assigned_sales_rep_id: string | null
          client_id: string
          close_time: string | null
          commission_amount: string | null
          created_at: string | null
          creator_user_id: string | null
          currency: string | null
          custom_fields: Json | null
          expected_close_date: string | null
          id: string
          label: string | null
          label_ids: string | null
          last_activity_date: string | null
          lost_reason: string | null
          lost_time: string | null
          next_activity_date: string | null
          no_origin_reason: string | null
          org_address: string | null
          org_pipedrive_id: string | null
          organization_name: string | null
          origin_meeting_id: string | null
          owner_email: string | null
          owner_id: string | null
          owner_name: string | null
          person_email: string | null
          person_name: string | null
          person_phone: string | null
          person_pipedrive_id: string | null
          pipedrive_add_time: string | null
          pipedrive_id: string
          pipedrive_stage_change_time: string | null
          pipedrive_update_time: string | null
          pipeline_id: string | null
          probability: number | null
          raw: Json | null
          sale_assigned_at: string | null
          sale_assigned_by: string | null
          stage: string | null
          stage_id: string | null
          status: string | null
          title: string | null
          updated_at: string | null
          visible_to: string | null
          won_date: string | null
          won_time: string | null
        }
        Insert: {
          amount?: number | null
          assigned_sales_rep_id?: string | null
          client_id: string
          close_time?: string | null
          commission_amount?: string | null
          created_at?: string | null
          creator_user_id?: string | null
          currency?: string | null
          custom_fields?: Json | null
          expected_close_date?: string | null
          id?: string
          label?: string | null
          label_ids?: string | null
          last_activity_date?: string | null
          lost_reason?: string | null
          lost_time?: string | null
          next_activity_date?: string | null
          no_origin_reason?: string | null
          org_address?: string | null
          org_pipedrive_id?: string | null
          organization_name?: string | null
          origin_meeting_id?: string | null
          owner_email?: string | null
          owner_id?: string | null
          owner_name?: string | null
          person_email?: string | null
          person_name?: string | null
          person_phone?: string | null
          person_pipedrive_id?: string | null
          pipedrive_add_time?: string | null
          pipedrive_id: string
          pipedrive_stage_change_time?: string | null
          pipedrive_update_time?: string | null
          pipeline_id?: string | null
          probability?: number | null
          raw?: Json | null
          sale_assigned_at?: string | null
          sale_assigned_by?: string | null
          stage?: string | null
          stage_id?: string | null
          status?: string | null
          title?: string | null
          updated_at?: string | null
          visible_to?: string | null
          won_date?: string | null
          won_time?: string | null
        }
        Update: {
          amount?: number | null
          assigned_sales_rep_id?: string | null
          client_id?: string
          close_time?: string | null
          commission_amount?: string | null
          created_at?: string | null
          creator_user_id?: string | null
          currency?: string | null
          custom_fields?: Json | null
          expected_close_date?: string | null
          id?: string
          label?: string | null
          label_ids?: string | null
          last_activity_date?: string | null
          lost_reason?: string | null
          lost_time?: string | null
          next_activity_date?: string | null
          no_origin_reason?: string | null
          org_address?: string | null
          org_pipedrive_id?: string | null
          organization_name?: string | null
          origin_meeting_id?: string | null
          owner_email?: string | null
          owner_id?: string | null
          owner_name?: string | null
          person_email?: string | null
          person_name?: string | null
          person_phone?: string | null
          person_pipedrive_id?: string | null
          pipedrive_add_time?: string | null
          pipedrive_id?: string
          pipedrive_stage_change_time?: string | null
          pipedrive_update_time?: string | null
          pipeline_id?: string | null
          probability?: number | null
          raw?: Json | null
          sale_assigned_at?: string | null
          sale_assigned_by?: string | null
          stage?: string | null
          stage_id?: string | null
          status?: string | null
          title?: string | null
          updated_at?: string | null
          visible_to?: string | null
          won_date?: string | null
          won_time?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pipedrive_deals_origin_meeting_id_fkey"
            columns: ["origin_meeting_id"]
            isOneToOne: false
            referencedRelation: "meetings"
            referencedColumns: ["id"]
          },
        ]
      }
      pipedrive_fields: {
        Row: {
          active_flag: boolean | null
          client_id: string
          created_at: string | null
          entity: string
          field_key: string
          field_type: string | null
          id: string
          is_custom: boolean | null
          name: string | null
          options: Json | null
          order_nr: number | null
          pipedrive_id: string | null
          raw: Json | null
          updated_at: string | null
        }
        Insert: {
          active_flag?: boolean | null
          client_id: string
          created_at?: string | null
          entity: string
          field_key: string
          field_type?: string | null
          id?: string
          is_custom?: boolean | null
          name?: string | null
          options?: Json | null
          order_nr?: number | null
          pipedrive_id?: string | null
          raw?: Json | null
          updated_at?: string | null
        }
        Update: {
          active_flag?: boolean | null
          client_id?: string
          created_at?: string | null
          entity?: string
          field_key?: string
          field_type?: string | null
          id?: string
          is_custom?: boolean | null
          name?: string | null
          options?: Json | null
          order_nr?: number | null
          pipedrive_id?: string | null
          raw?: Json | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pipedrive_fields_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      pipedrive_files: {
        Row: {
          active_flag: boolean | null
          activity_pipedrive_id: string | null
          client_id: string
          created_at: string | null
          deal_pipedrive_id: string | null
          file_name: string | null
          file_size: number | null
          file_type: string | null
          id: string
          lead_pipedrive_id: string | null
          org_pipedrive_id: string | null
          person_pipedrive_id: string | null
          pipedrive_add_time: string | null
          pipedrive_id: string
          pipedrive_update_time: string | null
          raw: Json | null
          remote_location: string | null
          updated_at: string | null
          url: string | null
        }
        Insert: {
          active_flag?: boolean | null
          activity_pipedrive_id?: string | null
          client_id: string
          created_at?: string | null
          deal_pipedrive_id?: string | null
          file_name?: string | null
          file_size?: number | null
          file_type?: string | null
          id?: string
          lead_pipedrive_id?: string | null
          org_pipedrive_id?: string | null
          person_pipedrive_id?: string | null
          pipedrive_add_time?: string | null
          pipedrive_id: string
          pipedrive_update_time?: string | null
          raw?: Json | null
          remote_location?: string | null
          updated_at?: string | null
          url?: string | null
        }
        Update: {
          active_flag?: boolean | null
          activity_pipedrive_id?: string | null
          client_id?: string
          created_at?: string | null
          deal_pipedrive_id?: string | null
          file_name?: string | null
          file_size?: number | null
          file_type?: string | null
          id?: string
          lead_pipedrive_id?: string | null
          org_pipedrive_id?: string | null
          person_pipedrive_id?: string | null
          pipedrive_add_time?: string | null
          pipedrive_id?: string
          pipedrive_update_time?: string | null
          raw?: Json | null
          remote_location?: string | null
          updated_at?: string | null
          url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pipedrive_files_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      pipedrive_leads: {
        Row: {
          amount: number | null
          channel: string | null
          client_id: string
          created_at: string | null
          currency: string | null
          custom_fields: Json | null
          expected_close_date: string | null
          id: string
          is_archived: boolean | null
          label_ids: Json | null
          org_pipedrive_id: string | null
          origin: string | null
          owner_id: string | null
          person_pipedrive_id: string | null
          pipedrive_add_time: string | null
          pipedrive_id: string
          pipedrive_update_time: string | null
          raw: Json | null
          source_name: string | null
          title: string | null
          updated_at: string | null
          was_seen: boolean | null
        }
        Insert: {
          amount?: number | null
          channel?: string | null
          client_id: string
          created_at?: string | null
          currency?: string | null
          custom_fields?: Json | null
          expected_close_date?: string | null
          id?: string
          is_archived?: boolean | null
          label_ids?: Json | null
          org_pipedrive_id?: string | null
          origin?: string | null
          owner_id?: string | null
          person_pipedrive_id?: string | null
          pipedrive_add_time?: string | null
          pipedrive_id: string
          pipedrive_update_time?: string | null
          raw?: Json | null
          source_name?: string | null
          title?: string | null
          updated_at?: string | null
          was_seen?: boolean | null
        }
        Update: {
          amount?: number | null
          channel?: string | null
          client_id?: string
          created_at?: string | null
          currency?: string | null
          custom_fields?: Json | null
          expected_close_date?: string | null
          id?: string
          is_archived?: boolean | null
          label_ids?: Json | null
          org_pipedrive_id?: string | null
          origin?: string | null
          owner_id?: string | null
          person_pipedrive_id?: string | null
          pipedrive_add_time?: string | null
          pipedrive_id?: string
          pipedrive_update_time?: string | null
          raw?: Json | null
          source_name?: string | null
          title?: string | null
          updated_at?: string | null
          was_seen?: boolean | null
        }
        Relationships: [
          {
            foreignKeyName: "pipedrive_leads_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      pipedrive_notes: {
        Row: {
          active_flag: boolean | null
          client_id: string
          content: string | null
          created_at: string | null
          deal_pipedrive_id: string | null
          id: string
          lead_pipedrive_id: string | null
          org_pipedrive_id: string | null
          person_pipedrive_id: string | null
          pinned_to_deal: boolean | null
          pinned_to_lead: boolean | null
          pinned_to_organization: boolean | null
          pinned_to_person: boolean | null
          pipedrive_add_time: string | null
          pipedrive_id: string
          pipedrive_update_time: string | null
          raw: Json | null
          updated_at: string | null
          user_id: string | null
          user_name: string | null
        }
        Insert: {
          active_flag?: boolean | null
          client_id: string
          content?: string | null
          created_at?: string | null
          deal_pipedrive_id?: string | null
          id?: string
          lead_pipedrive_id?: string | null
          org_pipedrive_id?: string | null
          person_pipedrive_id?: string | null
          pinned_to_deal?: boolean | null
          pinned_to_lead?: boolean | null
          pinned_to_organization?: boolean | null
          pinned_to_person?: boolean | null
          pipedrive_add_time?: string | null
          pipedrive_id: string
          pipedrive_update_time?: string | null
          raw?: Json | null
          updated_at?: string | null
          user_id?: string | null
          user_name?: string | null
        }
        Update: {
          active_flag?: boolean | null
          client_id?: string
          content?: string | null
          created_at?: string | null
          deal_pipedrive_id?: string | null
          id?: string
          lead_pipedrive_id?: string | null
          org_pipedrive_id?: string | null
          person_pipedrive_id?: string | null
          pinned_to_deal?: boolean | null
          pinned_to_lead?: boolean | null
          pinned_to_organization?: boolean | null
          pinned_to_person?: boolean | null
          pipedrive_add_time?: string | null
          pipedrive_id?: string
          pipedrive_update_time?: string | null
          raw?: Json | null
          updated_at?: string | null
          user_id?: string | null
          user_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pipedrive_notes_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      pipedrive_organizations: {
        Row: {
          active_flag: boolean | null
          activities_count: number | null
          add_time: string | null
          address: string | null
          address_country: string | null
          address_locality: string | null
          address_postal_code: string | null
          cc_email: string | null
          client_id: string
          created_at: string | null
          custom_fields: Json | null
          id: string
          label: string | null
          label_ids: string | null
          last_activity_date: string | null
          lost_deals_count: number | null
          name: string
          next_activity_date: string | null
          open_deals_count: number | null
          owner_email: string | null
          owner_id: string | null
          people_count: number | null
          pipedrive_id: string
          raw: Json | null
          update_time: string | null
          updated_at: string | null
          visible_to: string | null
          won_deals_count: number | null
        }
        Insert: {
          active_flag?: boolean | null
          activities_count?: number | null
          add_time?: string | null
          address?: string | null
          address_country?: string | null
          address_locality?: string | null
          address_postal_code?: string | null
          cc_email?: string | null
          client_id: string
          created_at?: string | null
          custom_fields?: Json | null
          id?: string
          label?: string | null
          label_ids?: string | null
          last_activity_date?: string | null
          lost_deals_count?: number | null
          name: string
          next_activity_date?: string | null
          open_deals_count?: number | null
          owner_email?: string | null
          owner_id?: string | null
          people_count?: number | null
          pipedrive_id: string
          raw?: Json | null
          update_time?: string | null
          updated_at?: string | null
          visible_to?: string | null
          won_deals_count?: number | null
        }
        Update: {
          active_flag?: boolean | null
          activities_count?: number | null
          add_time?: string | null
          address?: string | null
          address_country?: string | null
          address_locality?: string | null
          address_postal_code?: string | null
          cc_email?: string | null
          client_id?: string
          created_at?: string | null
          custom_fields?: Json | null
          id?: string
          label?: string | null
          label_ids?: string | null
          last_activity_date?: string | null
          lost_deals_count?: number | null
          name?: string
          next_activity_date?: string | null
          open_deals_count?: number | null
          owner_email?: string | null
          owner_id?: string | null
          people_count?: number | null
          pipedrive_id?: string
          raw?: Json | null
          update_time?: string | null
          updated_at?: string | null
          visible_to?: string | null
          won_deals_count?: number | null
        }
        Relationships: []
      }
      pipedrive_outbox: {
        Row: {
          attempts: number
          changed: Json
          client_id: string
          created_at: string
          entity: string
          error_message: string | null
          id: string
          operation: string
          pipedrive_id: string
          processed_at: string | null
          status: string
        }
        Insert: {
          attempts?: number
          changed: Json
          client_id: string
          created_at?: string
          entity: string
          error_message?: string | null
          id?: string
          operation?: string
          pipedrive_id: string
          processed_at?: string | null
          status?: string
        }
        Update: {
          attempts?: number
          changed?: Json
          client_id?: string
          created_at?: string
          entity?: string
          error_message?: string | null
          id?: string
          operation?: string
          pipedrive_id?: string
          processed_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "pipedrive_outbox_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      pipedrive_persons: {
        Row: {
          active_flag: boolean | null
          activities_count: number | null
          client_id: string
          created_at: string | null
          custom_fields: Json | null
          emails: Json | null
          first_name: string | null
          id: string
          label: string | null
          label_ids: string | null
          last_activity_date: string | null
          last_name: string | null
          lost_deals_count: number | null
          marketing_status: string | null
          name: string | null
          next_activity_date: string | null
          notes_count: number | null
          open_deals_count: number | null
          org_pipedrive_id: string | null
          owner_email: string | null
          owner_id: string | null
          phones: Json | null
          pipedrive_add_time: string | null
          pipedrive_id: string
          pipedrive_update_time: string | null
          primary_email: string | null
          primary_phone: string | null
          raw: Json | null
          updated_at: string | null
          visible_to: string | null
          won_deals_count: number | null
        }
        Insert: {
          active_flag?: boolean | null
          activities_count?: number | null
          client_id: string
          created_at?: string | null
          custom_fields?: Json | null
          emails?: Json | null
          first_name?: string | null
          id?: string
          label?: string | null
          label_ids?: string | null
          last_activity_date?: string | null
          last_name?: string | null
          lost_deals_count?: number | null
          marketing_status?: string | null
          name?: string | null
          next_activity_date?: string | null
          notes_count?: number | null
          open_deals_count?: number | null
          org_pipedrive_id?: string | null
          owner_email?: string | null
          owner_id?: string | null
          phones?: Json | null
          pipedrive_add_time?: string | null
          pipedrive_id: string
          pipedrive_update_time?: string | null
          primary_email?: string | null
          primary_phone?: string | null
          raw?: Json | null
          updated_at?: string | null
          visible_to?: string | null
          won_deals_count?: number | null
        }
        Update: {
          active_flag?: boolean | null
          activities_count?: number | null
          client_id?: string
          created_at?: string | null
          custom_fields?: Json | null
          emails?: Json | null
          first_name?: string | null
          id?: string
          label?: string | null
          label_ids?: string | null
          last_activity_date?: string | null
          last_name?: string | null
          lost_deals_count?: number | null
          marketing_status?: string | null
          name?: string | null
          next_activity_date?: string | null
          notes_count?: number | null
          open_deals_count?: number | null
          org_pipedrive_id?: string | null
          owner_email?: string | null
          owner_id?: string | null
          phones?: Json | null
          pipedrive_add_time?: string | null
          pipedrive_id?: string
          pipedrive_update_time?: string | null
          primary_email?: string | null
          primary_phone?: string | null
          raw?: Json | null
          updated_at?: string | null
          visible_to?: string | null
          won_deals_count?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "pipedrive_persons_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      pipedrive_pipelines: {
        Row: {
          active_flag: boolean | null
          client_id: string
          created_at: string | null
          id: string
          name: string
          pipedrive_id: string
          updated_at: string | null
        }
        Insert: {
          active_flag?: boolean | null
          client_id: string
          created_at?: string | null
          id?: string
          name: string
          pipedrive_id: string
          updated_at?: string | null
        }
        Update: {
          active_flag?: boolean | null
          client_id?: string
          created_at?: string | null
          id?: string
          name?: string
          pipedrive_id?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      pipedrive_products: {
        Row: {
          active_flag: boolean | null
          client_id: string
          code: string | null
          created_at: string | null
          custom_fields: Json | null
          id: string
          name: string | null
          owner_id: string | null
          pipedrive_add_time: string | null
          pipedrive_id: string
          pipedrive_update_time: string | null
          prices: Json | null
          raw: Json | null
          unit: string | null
          updated_at: string | null
          visible_to: string | null
        }
        Insert: {
          active_flag?: boolean | null
          client_id: string
          code?: string | null
          created_at?: string | null
          custom_fields?: Json | null
          id?: string
          name?: string | null
          owner_id?: string | null
          pipedrive_add_time?: string | null
          pipedrive_id: string
          pipedrive_update_time?: string | null
          prices?: Json | null
          raw?: Json | null
          unit?: string | null
          updated_at?: string | null
          visible_to?: string | null
        }
        Update: {
          active_flag?: boolean | null
          client_id?: string
          code?: string | null
          created_at?: string | null
          custom_fields?: Json | null
          id?: string
          name?: string | null
          owner_id?: string | null
          pipedrive_add_time?: string | null
          pipedrive_id?: string
          pipedrive_update_time?: string | null
          prices?: Json | null
          raw?: Json | null
          unit?: string | null
          updated_at?: string | null
          visible_to?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pipedrive_products_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      pipedrive_stages: {
        Row: {
          active_flag: boolean | null
          client_id: string
          created_at: string | null
          id: string
          name: string
          pipedrive_id: string
          pipeline_id: string | null
          stage_order: number | null
          updated_at: string | null
        }
        Insert: {
          active_flag?: boolean | null
          client_id: string
          created_at?: string | null
          id?: string
          name: string
          pipedrive_id: string
          pipeline_id?: string | null
          stage_order?: number | null
          updated_at?: string | null
        }
        Update: {
          active_flag?: boolean | null
          client_id?: string
          created_at?: string | null
          id?: string
          name?: string
          pipedrive_id?: string
          pipeline_id?: string | null
          stage_order?: number | null
          updated_at?: string | null
        }
        Relationships: []
      }
      pipedrive_sync_checkpoints: {
        Row: {
          client_id: string
          completed_at: string | null
          entity: string
          id: string
          next_start: number
          updated_at: string | null
        }
        Insert: {
          client_id: string
          completed_at?: string | null
          entity: string
          id?: string
          next_start?: number
          updated_at?: string | null
        }
        Update: {
          client_id?: string
          completed_at?: string | null
          entity?: string
          id?: string
          next_start?: number
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pipedrive_sync_checkpoints_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      pipedrive_sync_log: {
        Row: {
          client_id: string
          error_message: string | null
          finished_at: string | null
          function_name: string
          id: string
          mode: string
          pipedrive_calls: number
          records_deleted: number
          records_upserted: number
          started_at: string
          status: string | null
          tokens_limit: number | null
          tokens_remaining: number | null
        }
        Insert: {
          client_id: string
          error_message?: string | null
          finished_at?: string | null
          function_name: string
          id?: string
          mode: string
          pipedrive_calls?: number
          records_deleted?: number
          records_upserted?: number
          started_at?: string
          status?: string | null
          tokens_limit?: number | null
          tokens_remaining?: number | null
        }
        Update: {
          client_id?: string
          error_message?: string | null
          finished_at?: string | null
          function_name?: string
          id?: string
          mode?: string
          pipedrive_calls?: number
          records_deleted?: number
          records_upserted?: number
          started_at?: string
          status?: string | null
          tokens_limit?: number | null
          tokens_remaining?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "pipedrive_sync_log_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      pipedrive_user_links: {
        Row: {
          client_id: string
          created_at: string
          id: string
          pipedrive_user_id: string
          user_id: string
        }
        Insert: {
          client_id: string
          created_at?: string
          id?: string
          pipedrive_user_id: string
          user_id: string
        }
        Update: {
          client_id?: string
          created_at?: string
          id?: string
          pipedrive_user_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pipedrive_user_links_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      pipedrive_users: {
        Row: {
          active_flag: boolean | null
          client_id: string
          created_at: string | null
          email: string | null
          icon_url: string | null
          id: string
          is_admin: boolean | null
          last_login: string | null
          name: string | null
          pipedrive_add_time: string | null
          pipedrive_id: string
          pipedrive_update_time: string | null
          raw: Json | null
          timezone_name: string | null
          updated_at: string | null
        }
        Insert: {
          active_flag?: boolean | null
          client_id: string
          created_at?: string | null
          email?: string | null
          icon_url?: string | null
          id?: string
          is_admin?: boolean | null
          last_login?: string | null
          name?: string | null
          pipedrive_add_time?: string | null
          pipedrive_id: string
          pipedrive_update_time?: string | null
          raw?: Json | null
          timezone_name?: string | null
          updated_at?: string | null
        }
        Update: {
          active_flag?: boolean | null
          client_id?: string
          created_at?: string | null
          email?: string | null
          icon_url?: string | null
          id?: string
          is_admin?: boolean | null
          last_login?: string | null
          name?: string | null
          pipedrive_add_time?: string | null
          pipedrive_id?: string
          pipedrive_update_time?: string | null
          raw?: Json | null
          timezone_name?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pipedrive_users_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      pipedrive_webhook_events: {
        Row: {
          client_id: string
          correlation_id: string | null
          created_at: string
          deal_id: string | null
          error_message: string | null
          event: string
          id: string
          object: string
          payload: Json | null
          pipedrive_event_time: string | null
          processed_at: string | null
          received_at: string
          status: string
        }
        Insert: {
          client_id: string
          correlation_id?: string | null
          created_at?: string
          deal_id?: string | null
          error_message?: string | null
          event: string
          id?: string
          object: string
          payload?: Json | null
          pipedrive_event_time?: string | null
          processed_at?: string | null
          received_at?: string
          status?: string
        }
        Update: {
          client_id?: string
          correlation_id?: string | null
          created_at?: string
          deal_id?: string | null
          error_message?: string | null
          event?: string
          id?: string
          object?: string
          payload?: Json | null
          pipedrive_event_time?: string | null
          processed_at?: string | null
          received_at?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "pipedrive_webhook_events_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      pipeline_monthly_targets: {
        Row: {
          aov_target: number | null
          client_id: string
          corrective_action: string | null
          created_at: string | null
          id: string
          month: number
          pipeline_pipedrive_id: string
          revenue_target: number
          updated_at: string | null
          year: number
        }
        Insert: {
          aov_target?: number | null
          client_id: string
          corrective_action?: string | null
          created_at?: string | null
          id?: string
          month: number
          pipeline_pipedrive_id: string
          revenue_target?: number
          updated_at?: string | null
          year: number
        }
        Update: {
          aov_target?: number | null
          client_id?: string
          corrective_action?: string | null
          created_at?: string | null
          id?: string
          month?: number
          pipeline_pipedrive_id?: string
          revenue_target?: number
          updated_at?: string | null
          year?: number
        }
        Relationships: []
      }
      profiles: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          avatar_url: string | null
          birthday: string | null
          created_at: string | null
          email: string
          full_name: string | null
          id: string
          is_active: string | null
          is_approved: boolean | null
          phone: string | null
          sales_function: string | null
          scheduling_client_id: string | null
          updated_at: string | null
        }
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          avatar_url?: string | null
          birthday?: string | null
          created_at?: string | null
          email: string
          full_name?: string | null
          id: string
          is_active?: string | null
          is_approved?: boolean | null
          phone?: string | null
          sales_function?: string | null
          scheduling_client_id?: string | null
          updated_at?: string | null
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          avatar_url?: string | null
          birthday?: string | null
          created_at?: string | null
          email?: string
          full_name?: string | null
          id?: string
          is_active?: string | null
          is_approved?: boolean | null
          phone?: string | null
          sales_function?: string | null
          scheduling_client_id?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      recovery_plan_items: {
        Row: {
          client_id: string | null
          created_at: string | null
          created_by: string | null
          description: string
          estimated_value: number | null
          help_needed: string | null
          id: string
          pipeline_id: string | null
          sdr_user_id: string | null
          updated_at: string | null
          week_end_date: string
        }
        Insert: {
          client_id?: string | null
          created_at?: string | null
          created_by?: string | null
          description: string
          estimated_value?: number | null
          help_needed?: string | null
          id?: string
          pipeline_id?: string | null
          sdr_user_id?: string | null
          updated_at?: string | null
          week_end_date: string
        }
        Update: {
          client_id?: string | null
          created_at?: string | null
          created_by?: string | null
          description?: string
          estimated_value?: number | null
          help_needed?: string | null
          id?: string
          pipeline_id?: string | null
          sdr_user_id?: string | null
          updated_at?: string | null
          week_end_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "recovery_plan_items_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      rep_company_assignments: {
        Row: {
          client_id: string
          company_email: string | null
          company_name: string
          created_at: string | null
          first_meeting_id: string | null
          id: string
          notes: string | null
          scheduled_by_user_id: string
          source: string
          updated_at: string | null
        }
        Insert: {
          client_id: string
          company_email?: string | null
          company_name: string
          created_at?: string | null
          first_meeting_id?: string | null
          id?: string
          notes?: string | null
          scheduled_by_user_id: string
          source?: string
          updated_at?: string | null
        }
        Update: {
          client_id?: string
          company_email?: string | null
          company_name?: string
          created_at?: string | null
          first_meeting_id?: string | null
          id?: string
          notes?: string | null
          scheduled_by_user_id?: string
          source?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "rep_company_assignments_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      sales_model_canvas: {
        Row: {
          client_id: string
          created_at: string | null
          description: string | null
          id: string
          is_active: boolean | null
          pipeline_id: string
          pipeline_name: string | null
          updated_at: string | null
        }
        Insert: {
          client_id: string
          created_at?: string | null
          description?: string | null
          id?: string
          is_active?: boolean | null
          pipeline_id: string
          pipeline_name?: string | null
          updated_at?: string | null
        }
        Update: {
          client_id?: string
          created_at?: string | null
          description?: string | null
          id?: string
          is_active?: boolean | null
          pipeline_id?: string
          pipeline_name?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      sp_expected_rates: {
        Row: {
          client_id: string
          created_at: string
          expected_rate: number
          from_stage_id: string
          id: string
          pipeline_id: string
          to_stage_id: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          client_id: string
          created_at?: string
          expected_rate: number
          from_stage_id: string
          id?: string
          pipeline_id: string
          to_stage_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          client_id?: string
          created_at?: string
          expected_rate?: number
          from_stage_id?: string
          id?: string
          pipeline_id?: string
          to_stage_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      sp_planning_targets: {
        Row: {
          aov_override: number | null
          client_id: string
          created_at: string
          created_by: string | null
          id: string
          period_end: string
          period_start: string
          pipeline_id: string
          revenue_target: number
          updated_at: string
        }
        Insert: {
          aov_override?: number | null
          client_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          period_end: string
          period_start: string
          pipeline_id: string
          revenue_target?: number
          updated_at?: string
        }
        Update: {
          aov_override?: number | null
          client_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          period_end?: string
          period_start?: string
          pipeline_id?: string
          revenue_target?: number
          updated_at?: string
        }
        Relationships: []
      }
      sp_stage_history: {
        Row: {
          changed_at: string
          client_id: string
          created_at: string
          deal_pipedrive_id: string
          from_stage_id: string | null
          id: string
          is_resolved_event: boolean
          pipedrive_flow_id: string | null
          pipeline_id: string | null
          resolved_status: string | null
          to_stage_id: string | null
        }
        Insert: {
          changed_at: string
          client_id: string
          created_at?: string
          deal_pipedrive_id: string
          from_stage_id?: string | null
          id?: string
          is_resolved_event?: boolean
          pipedrive_flow_id?: string | null
          pipeline_id?: string | null
          resolved_status?: string | null
          to_stage_id?: string | null
        }
        Update: {
          changed_at?: string
          client_id?: string
          created_at?: string
          deal_pipedrive_id?: string
          from_stage_id?: string | null
          id?: string
          is_resolved_event?: boolean
          pipedrive_flow_id?: string | null
          pipeline_id?: string | null
          resolved_status?: string | null
          to_stage_id?: string | null
        }
        Relationships: []
      }
      sp_view_preferences: {
        Row: {
          calculated_rate_window: string
          client_id: string
          cohort_granularity: string
          created_at: string
          id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          calculated_rate_window?: string
          client_id: string
          cohort_granularity?: string
          created_at?: string
          id?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          calculated_rate_window?: string
          client_id?: string
          cohort_granularity?: string
          created_at?: string
          id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      strategy_hypotheses: {
        Row: {
          actual_outcome: string | null
          assigned_to: string | null
          bottleneck_id: string | null
          client_id: string
          created_at: string
          created_by: string | null
          description: string | null
          expected_outcome: string | null
          id: string
          status: string
          tasks: Json | null
          team_members: string[] | null
          test_end_date: string | null
          test_start_date: string | null
          title: string
          updated_at: string
        }
        Insert: {
          actual_outcome?: string | null
          assigned_to?: string | null
          bottleneck_id?: string | null
          client_id: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          expected_outcome?: string | null
          id?: string
          status?: string
          tasks?: Json | null
          team_members?: string[] | null
          test_end_date?: string | null
          test_start_date?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          actual_outcome?: string | null
          assigned_to?: string | null
          bottleneck_id?: string | null
          client_id?: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          expected_outcome?: string | null
          id?: string
          status?: string
          tasks?: Json | null
          team_members?: string[] | null
          test_end_date?: string | null
          test_start_date?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      structured_notes: {
        Row: {
          category_id: string | null
          client_id: string | null
          created_at: string | null
          created_by: string | null
          description: string
          due_date: string | null
          id: string
          is_impediment: boolean
          owner_name: string | null
          user_id: string
          week_end_date: string
        }
        Insert: {
          category_id?: string | null
          client_id?: string | null
          created_at?: string | null
          created_by?: string | null
          description: string
          due_date?: string | null
          id?: string
          is_impediment?: boolean
          owner_name?: string | null
          user_id: string
          week_end_date: string
        }
        Update: {
          category_id?: string | null
          client_id?: string | null
          created_at?: string | null
          created_by?: string | null
          description?: string
          due_date?: string | null
          id?: string
          is_impediment?: boolean
          owner_name?: string | null
          user_id?: string
          week_end_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "structured_notes_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "note_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "structured_notes_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      suggestion_responses: {
        Row: {
          created_at: string
          id: string
          message: string
          suggestion_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          message: string
          suggestion_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          message?: string
          suggestion_id?: string
          user_id?: string
        }
        Relationships: []
      }
      suggestions: {
        Row: {
          ai_generated_prompt: string | null
          content: string
          created_at: string
          goal_achieved: boolean | null
          id: string
          owner_responded_at: string | null
          owner_response: string | null
          page_route: string
          priority: string | null
          resolved_at: string | null
          resolved_by: string | null
          screenshot_url: string | null
          status: string
          updated_at: string
          user_id: string
          user_observation: string | null
          user_replied_at: string | null
          user_reply: string | null
        }
        Insert: {
          ai_generated_prompt?: string | null
          content: string
          created_at?: string
          goal_achieved?: boolean | null
          id?: string
          owner_responded_at?: string | null
          owner_response?: string | null
          page_route: string
          priority?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          screenshot_url?: string | null
          status?: string
          updated_at?: string
          user_id: string
          user_observation?: string | null
          user_replied_at?: string | null
          user_reply?: string | null
        }
        Update: {
          ai_generated_prompt?: string | null
          content?: string
          created_at?: string
          goal_achieved?: boolean | null
          id?: string
          owner_responded_at?: string | null
          owner_response?: string | null
          page_route?: string
          priority?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          screenshot_url?: string | null
          status?: string
          updated_at?: string
          user_id?: string
          user_observation?: string | null
          user_replied_at?: string | null
          user_reply?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "suggestions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      support_tickets: {
        Row: {
          assigned_to: string | null
          client_id: string
          created_at: string
          created_by: string | null
          deal_pipedrive_id: string | null
          id: string
          needed_to_proceed: string | null
          priority: string
          problem: string | null
          resolved_at: string | null
          sort_order: number
          status: string
          title: string
          updated_at: string
        }
        Insert: {
          assigned_to?: string | null
          client_id: string
          created_at?: string
          created_by?: string | null
          deal_pipedrive_id?: string | null
          id?: string
          needed_to_proceed?: string | null
          priority?: string
          problem?: string | null
          resolved_at?: string | null
          sort_order?: number
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          assigned_to?: string | null
          client_id?: string
          created_at?: string
          created_by?: string | null
          deal_pipedrive_id?: string | null
          id?: string
          needed_to_proceed?: string | null
          priority?: string
          problem?: string | null
          resolved_at?: string | null
          sort_order?: number
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "support_tickets_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      task_comments: {
        Row: {
          content: string
          created_at: string | null
          id: string
          task_id: string
          updated_at: string | null
          user_id: string
        }
        Insert: {
          content: string
          created_at?: string | null
          id?: string
          task_id: string
          updated_at?: string | null
          user_id: string
        }
        Update: {
          content?: string
          created_at?: string | null
          id?: string
          task_id?: string
          updated_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      task_statuses: {
        Row: {
          client_id: string | null
          color: string | null
          created_at: string | null
          id: string
          is_default: boolean | null
          name: string
          position: number | null
          updated_at: string | null
        }
        Insert: {
          client_id?: string | null
          color?: string | null
          created_at?: string | null
          id?: string
          is_default?: boolean | null
          name: string
          position?: number | null
          updated_at?: string | null
        }
        Update: {
          client_id?: string | null
          color?: string | null
          created_at?: string | null
          id?: string
          is_default?: boolean | null
          name?: string
          position?: number | null
          updated_at?: string | null
        }
        Relationships: []
      }
      task_subtasks: {
        Row: {
          completed: boolean | null
          created_at: string | null
          id: string
          position: number | null
          task_id: string
          title: string
          updated_at: string | null
        }
        Insert: {
          completed?: boolean | null
          created_at?: string | null
          id?: string
          position?: number | null
          task_id: string
          title: string
          updated_at?: string | null
        }
        Update: {
          completed?: boolean | null
          created_at?: string | null
          id?: string
          position?: number | null
          task_id?: string
          title?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      task_tag_assignments: {
        Row: {
          created_at: string | null
          tag_id: string
          task_id: string
        }
        Insert: {
          created_at?: string | null
          tag_id: string
          task_id: string
        }
        Update: {
          created_at?: string | null
          tag_id?: string
          task_id?: string
        }
        Relationships: []
      }
      task_tags: {
        Row: {
          client_id: string | null
          color: string | null
          created_at: string | null
          id: string
          name: string
        }
        Insert: {
          client_id?: string | null
          color?: string | null
          created_at?: string | null
          id?: string
          name: string
        }
        Update: {
          client_id?: string | null
          color?: string | null
          created_at?: string | null
          id?: string
          name?: string
        }
        Relationships: []
      }
      tasks: {
        Row: {
          assigned_to: string
          client_id: string
          completed_at: string | null
          created_at: string | null
          created_by: string | null
          description: string | null
          due_date: string | null
          funnel_activity_id: string | null
          goal_task_id: string | null
          id: string
          is_recurring: string | null
          pipedrive_deal_id: string | null
          position: number | null
          priority: string | null
          recurrence_day: string | null
          recurrence_pattern: string | null
          status: string | null
          status_id: string | null
          title: string
          updated_at: string | null
        }
        Insert: {
          assigned_to: string
          client_id: string
          completed_at?: string | null
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          due_date?: string | null
          funnel_activity_id?: string | null
          goal_task_id?: string | null
          id?: string
          is_recurring?: string | null
          pipedrive_deal_id?: string | null
          position?: number | null
          priority?: string | null
          recurrence_day?: string | null
          recurrence_pattern?: string | null
          status?: string | null
          status_id?: string | null
          title: string
          updated_at?: string | null
        }
        Update: {
          assigned_to?: string
          client_id?: string
          completed_at?: string | null
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          due_date?: string | null
          funnel_activity_id?: string | null
          goal_task_id?: string | null
          id?: string
          is_recurring?: string | null
          pipedrive_deal_id?: string | null
          position?: number | null
          priority?: string | null
          recurrence_day?: string | null
          recurrence_pattern?: string | null
          status?: string | null
          status_id?: string | null
          title?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "tasks_funnel_activity_id_fkey"
            columns: ["funnel_activity_id"]
            isOneToOne: false
            referencedRelation: "funnel_activities"
            referencedColumns: ["id"]
          },
        ]
      }
      taxes: {
        Row: {
          applies_to: string
          created_at: string
          created_by: string | null
          due_date: string
          id: string
          name: string
          notes: string | null
          paid_at: string | null
          payment_amount: number | null
          reference_month: string
          type: string
          updated_at: string
          value: number
        }
        Insert: {
          applies_to: string
          created_at?: string
          created_by?: string | null
          due_date: string
          id?: string
          name: string
          notes?: string | null
          paid_at?: string | null
          payment_amount?: number | null
          reference_month: string
          type: string
          updated_at?: string
          value: number
        }
        Update: {
          applies_to?: string
          created_at?: string
          created_by?: string | null
          due_date?: string
          id?: string
          name?: string
          notes?: string | null
          paid_at?: string | null
          payment_amount?: number | null
          reference_month?: string
          type?: string
          updated_at?: string
          value?: number
        }
        Relationships: []
      }
      user_goal_allocations: {
        Row: {
          allocation_type: string
          client_id: string
          created_at: string | null
          id: string
          meetings_allocation: number | null
          meetings_allocation_percent: number | null
          notes: string | null
          orders_allocation: number | null
          orders_allocation_percent: number | null
          planning_id: string
          revenue_allocation: number | null
          revenue_allocation_percent: number | null
          updated_at: string | null
          user_id: string
        }
        Insert: {
          allocation_type?: string
          client_id: string
          created_at?: string | null
          id?: string
          meetings_allocation?: number | null
          meetings_allocation_percent?: number | null
          notes?: string | null
          orders_allocation?: number | null
          orders_allocation_percent?: number | null
          planning_id: string
          revenue_allocation?: number | null
          revenue_allocation_percent?: number | null
          updated_at?: string | null
          user_id: string
        }
        Update: {
          allocation_type?: string
          client_id?: string
          created_at?: string | null
          id?: string
          meetings_allocation?: number | null
          meetings_allocation_percent?: number | null
          notes?: string | null
          orders_allocation?: number | null
          orders_allocation_percent?: number | null
          planning_id?: string
          revenue_allocation?: number | null
          revenue_allocation_percent?: number | null
          updated_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      user_goal_tasks: {
        Row: {
          actual_value: number | null
          allocation_id: string
          contributes_to: string | null
          created_at: string | null
          id: string
          is_active: boolean | null
          sort_order: number | null
          target_value: number | null
          task_name: string
          task_type: string
          tracking_mode: string
          updated_at: string | null
          user_id: string
        }
        Insert: {
          actual_value?: number | null
          allocation_id: string
          contributes_to?: string | null
          created_at?: string | null
          id?: string
          is_active?: boolean | null
          sort_order?: number | null
          target_value?: number | null
          task_name: string
          task_type?: string
          tracking_mode?: string
          updated_at?: string | null
          user_id: string
        }
        Update: {
          actual_value?: number | null
          allocation_id?: string
          contributes_to?: string | null
          created_at?: string | null
          id?: string
          is_active?: boolean | null
          sort_order?: number | null
          target_value?: number | null
          task_name?: string
          task_type?: string
          tracking_mode?: string
          updated_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      user_goals: {
        Row: {
          client_id: string
          created_at: string | null
          daily_meetings_target: number | null
          daily_orders_target: number | null
          daily_revenue_target: number | null
          id: string
          month: number
          monthly_meetings_target: number | null
          monthly_orders_target: number | null
          monthly_revenue_target: number | null
          notes: string | null
          updated_at: string | null
          user_id: string
          weekly_meetings_target: number | null
          weekly_orders_target: number | null
          weekly_revenue_target: number | null
          year: number
        }
        Insert: {
          client_id: string
          created_at?: string | null
          daily_meetings_target?: number | null
          daily_orders_target?: number | null
          daily_revenue_target?: number | null
          id?: string
          month: number
          monthly_meetings_target?: number | null
          monthly_orders_target?: number | null
          monthly_revenue_target?: number | null
          notes?: string | null
          updated_at?: string | null
          user_id: string
          weekly_meetings_target?: number | null
          weekly_orders_target?: number | null
          weekly_revenue_target?: number | null
          year: number
        }
        Update: {
          client_id?: string
          created_at?: string | null
          daily_meetings_target?: number | null
          daily_orders_target?: number | null
          daily_revenue_target?: number | null
          id?: string
          month?: number
          monthly_meetings_target?: number | null
          monthly_orders_target?: number | null
          monthly_revenue_target?: number | null
          notes?: string | null
          updated_at?: string | null
          user_id?: string
          weekly_meetings_target?: number | null
          weekly_orders_target?: number | null
          weekly_revenue_target?: number | null
          year?: number
        }
        Relationships: []
      }
      user_pdi: {
        Row: {
          career_goals: string | null
          created_at: string | null
          id: string
          strengths: string | null
          updated_at: string | null
          user_id: string
          year: number
        }
        Insert: {
          career_goals?: string | null
          created_at?: string | null
          id?: string
          strengths?: string | null
          updated_at?: string | null
          user_id: string
          year: number
        }
        Update: {
          career_goals?: string | null
          created_at?: string | null
          id?: string
          strengths?: string | null
          updated_at?: string | null
          user_id?: string
          year?: number
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string | null
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          created_at?: string | null
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string | null
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      weekly_commitments: {
        Row: {
          client_id: string | null
          created_at: string | null
          created_by: string | null
          description: string
          done_at: string | null
          due_date: string | null
          id: string
          owner_name: string
          owner_user_id: string | null
          pipeline_id: string | null
          sdr_user_id: string | null
          status: string
          week_end_date: string
        }
        Insert: {
          client_id?: string | null
          created_at?: string | null
          created_by?: string | null
          description: string
          done_at?: string | null
          due_date?: string | null
          id?: string
          owner_name: string
          owner_user_id?: string | null
          pipeline_id?: string | null
          sdr_user_id?: string | null
          status?: string
          week_end_date: string
        }
        Update: {
          client_id?: string | null
          created_at?: string | null
          created_by?: string | null
          description?: string
          done_at?: string | null
          due_date?: string | null
          id?: string
          owner_name?: string
          owner_user_id?: string | null
          pipeline_id?: string | null
          sdr_user_id?: string | null
          status?: string
          week_end_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "weekly_commitments_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      weekly_targets: {
        Row: {
          aov_target: number | null
          business_days: string | null
          created_at: string | null
          id: string
          orders_actual: number | null
          orders_target: number | null
          planning_id: string
          revenue_actual: number | null
          revenue_target: number | null
          updated_at: string | null
          week_number: number
        }
        Insert: {
          aov_target?: number | null
          business_days?: string | null
          created_at?: string | null
          id?: string
          orders_actual?: number | null
          orders_target?: number | null
          planning_id: string
          revenue_actual?: number | null
          revenue_target?: number | null
          updated_at?: string | null
          week_number: number
        }
        Update: {
          aov_target?: number | null
          business_days?: string | null
          created_at?: string | null
          id?: string
          orders_actual?: number | null
          orders_target?: number | null
          planning_id?: string
          revenue_actual?: number | null
          revenue_target?: number | null
          updated_at?: string | null
          week_number?: number
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      can_confirm_commissions: { Args: { _user_id: string }; Returns: boolean }
      delete_team_member: {
        Args: { target_user_id: string }
        Returns: undefined
      }
      has_client_access: {
        Args: { _client_id: string; _user_id: string }
        Returns: boolean
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_approved: { Args: { _user_id: string }; Returns: boolean }
      is_approved_user: { Args: { _user_id: string }; Returns: boolean }
      is_external_client: { Args: { _user_id: string }; Returns: boolean }
      is_owner: { Args: { _user_id: string }; Returns: boolean }
      portal_list_clients: {
        Args: never
        Returns: {
          country: string
          currency: string
          id: string
          is_active: boolean
          logo_url: string
          name: string
        }[]
      }
      portal_meeting_activities: {
        Args: { _client_id: string }
        Returns: {
          done: boolean
          n: number
          type: string
        }[]
      }
    }
    Enums: {
      app_role: "manager" | "sales_rep" | "owner" | "developer" | "client"
      meeting_note_source: "google_meet" | "manual_note" | "phone_call"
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
  public: {
    Enums: {
      app_role: ["manager", "sales_rep", "owner", "developer", "client"],
      meeting_note_source: ["google_meet", "manual_note", "phone_call"],
    },
  },
} as const
