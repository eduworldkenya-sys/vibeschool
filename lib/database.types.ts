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
    PostgrestVersion: "14.5"
  }
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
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
      vibetutor_requests: {
        Row: {
          available_days: string[]
          area: string | null
          budget_kes: number | null
          created_at: string
          dayparts: string[]
          id: string
          learner_label: string
          levels: string[]
          note: string | null
          phone: string | null
          public_preview: boolean
          requester_id: string
          source: string | null
          status: string
          subjects: string[]
          teaching_mode: string
          updated_at: string
        }
        Insert: {
          available_days?: string[]
          area?: string | null
          budget_kes?: number | null
          created_at?: string
          dayparts?: string[]
          id?: string
          learner_label?: string
          levels?: string[]
          note?: string | null
          phone?: string | null
          public_preview?: boolean
          requester_id: string
          source?: string | null
          status?: string
          subjects?: string[]
          teaching_mode?: string
          updated_at?: string
        }
        Update: {
          available_days?: string[]
          area?: string | null
          budget_kes?: number | null
          created_at?: string
          dayparts?: string[]
          id?: string
          learner_label?: string
          levels?: string[]
          note?: string | null
          phone?: string | null
          public_preview?: boolean
          requester_id?: string
          source?: string | null
          status?: string
          subjects?: string[]
          teaching_mode?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "vibetutor_requests_requester_id_fkey"
            columns: ["requester_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      vibetutor_tutors: {
        Row: {
          area: string | null
          available_days: string[]
          bio: string | null
          created_at: string
          dayparts: string[]
          display_name: string
          holiday_available: boolean
          levels: string[]
          phone: string | null
          photo_path: string | null
          profile_id: string
          rate_kes: number | null
          source: string | null
          status: string
          subjects: string[]
          teaching_mode: string
          updated_at: string
        }
        Insert: {
          area?: string | null
          available_days?: string[]
          bio?: string | null
          created_at?: string
          dayparts?: string[]
          display_name: string
          holiday_available?: boolean
          levels?: string[]
          phone?: string | null
          photo_path?: string | null
          profile_id: string
          rate_kes?: number | null
          source?: string | null
          status?: string
          subjects?: string[]
          teaching_mode?: string
          updated_at?: string
        }
        Update: {
          area?: string | null
          available_days?: string[]
          bio?: string | null
          created_at?: string
          dayparts?: string[]
          display_name?: string
          holiday_available?: boolean
          levels?: string[]
          phone?: string | null
          photo_path?: string | null
          profile_id?: string
          rate_kes?: number | null
          source?: string | null
          status?: string
          subjects?: string[]
          teaching_mode?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "vibetutor_tutors_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      academic_terms: {
        Row: {
          academic_year: number
          created_at: string | null
          end_date: string
          id: string
          name: string
          school_id: string
          start_date: string
          status: string
          term: number
          updated_at: string | null
        }
        Insert: {
          academic_year: number
          created_at?: string | null
          end_date: string
          id?: string
          name: string
          school_id: string
          start_date: string
          status?: string
          term: number
          updated_at?: string | null
        }
        Update: {
          academic_year?: number
          created_at?: string | null
          end_date?: string
          id?: string
          name?: string
          school_id?: string
          start_date?: string
          status?: string
          term?: number
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "academic_terms_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_announcements: {
        Row: {
          audience: string
          body: string
          class_id: string | null
          created_at: string
          created_by: string | null
          deleted_at: string | null
          id: string
          scheduled_at: string | null
          school_id: string
          sent: boolean
          sent_at: string | null
          title: string
        }
        Insert: {
          audience: string
          body: string
          class_id?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          id?: string
          scheduled_at?: string | null
          school_id: string
          sent?: boolean
          sent_at?: string | null
          title: string
        }
        Update: {
          audience?: string
          body?: string
          class_id?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          id?: string
          scheduled_at?: string | null
          school_id?: string
          sent?: boolean
          sent_at?: string | null
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "admin_announcements_class_id_fkey"
            columns: ["class_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_announcements_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_announcements_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "vibelearn_leaderboard"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_announcements_school_id_fkey"
          