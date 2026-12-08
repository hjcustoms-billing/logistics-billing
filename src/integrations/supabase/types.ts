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
  public: {
    Tables: {
      app_feedback: {
        Row: {
          created_at: string
          id: string
          message: string
          user_id: string | null
        }
        Insert: {
          created_at?: string
          id?: string
          message: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          message?: string
          user_id?: string | null
        }
        Relationships: []
      }
      bank_accounts: {
        Row: {
          account_code: string | null
          account_holder: string
          account_number: string
          bank_name: string
          branch: string | null
          company_id: string | null
          created_at: string
          created_by: string | null
          id: string
          is_active: boolean
          payee_name: string
          payment_type: Database["public"]["Enums"]["payment_type"]
          reviewed_at: string | null
          reviewed_by: string | null
          updated_at: string
        }
        Insert: {
          account_code?: string | null
          account_holder: string
          account_number: string
          bank_name: string
          branch?: string | null
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          payee_name: string
          payment_type?: Database["public"]["Enums"]["payment_type"]
          reviewed_at?: string | null
          reviewed_by?: string | null
          updated_at?: string
        }
        Update: {
          account_code?: string | null
          account_holder?: string
          account_number?: string
          bank_name?: string
          branch?: string | null
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          payee_name?: string
          payment_type?: Database["public"]["Enums"]["payment_type"]
          reviewed_at?: string | null
          reviewed_by?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "bank_accounts_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      banks: {
        Row: {
          code: string | null
          created_at: string
          id: string
          is_active: boolean
          name: string
          sort_order: number
          updated_at: string
        }
        Insert: {
          code?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          code?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      teams: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          name: string
          sort_order: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      billing_compose_drafts: {
        Row: {
          payload: Json
          updated_at: string
          user_id: string
        }
        Insert: {
          payload: Json
          updated_at?: string
          user_id: string
        }
        Update: {
          payload?: Json
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      billing_items: {
        Row: {
          billing_id: string
          category: Database["public"]["Enums"]["cost_category"]
          created_at: string
          description: string | null
          id: string
          payee_account_id: string | null
          payment_type: Database["public"]["Enums"]["payment_type"]
          purchase_invoice_id: string | null
          sales_confirm_status: string | null
          sales_confirmed_at: string | null
          sales_invoice_amount: number | null
          sales_invoice_issue_date: string | null
          sales_invoice_recipient: string | null
          sort_order: number
          supplier_id: string | null
          supply_amount: number
          total_amount: number
          updated_at: string
          vat_amount: number
        }
        Insert: {
          billing_id: string
          category?: Database["public"]["Enums"]["cost_category"]
          created_at?: string
          description?: string | null
          id?: string
          payee_account_id?: string | null
          payment_type?: Database["public"]["Enums"]["payment_type"]
          purchase_invoice_id?: string | null
          sales_confirm_status?: string | null
          sales_confirmed_at?: string | null
          sales_invoice_amount?: number | null
          sales_invoice_issue_date?: string | null
          sales_invoice_recipient?: string | null
          sort_order?: number
          supplier_id?: string | null
          supply_amount?: number
          total_amount?: number
          updated_at?: string
          vat_amount?: number
        }
        Update: {
          billing_id?: string
          category?: Database["public"]["Enums"]["cost_category"]
          created_at?: string
          description?: string | null
          id?: string
          payee_account_id?: string | null
          payment_type?: Database["public"]["Enums"]["payment_type"]
          purchase_invoice_id?: string | null
          sales_confirm_status?: string | null
          sales_confirmed_at?: string | null
          sales_invoice_amount?: number | null
          sales_invoice_issue_date?: string | null
          sales_invoice_recipient?: string | null
          sort_order?: number
          supplier_id?: string | null
          supply_amount?: number
          total_amount?: number
          updated_at?: string
          vat_amount?: number
        }
        Relationships: [
          {
            foreignKeyName: "billing_items_billing_id_fkey"
            columns: ["billing_id"]
            isOneToOne: false
            referencedRelation: "billings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "billing_items_payee_account_id_fkey"
            columns: ["payee_account_id"]
            isOneToOne: false
            referencedRelation: "bank_accounts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "billing_items_purchase_invoice_id_fkey"
            columns: ["purchase_invoice_id"]
            isOneToOne: false
            referencedRelation: "purchase_invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "billing_items_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      billings: {
        Row: {
          billing_month: string
          created_at: string
          id: string
          issue_date: string
          manager_name: string | null
          team_name: string | null
          memo: string | null
          review_comment: string | null
          owner_user_id: string | null
          paid_at: string | null
          shipper_id: string
          status: Database["public"]["Enums"]["billing_status"]
          total_amount: number
          total_supply: number
          total_vat: number
          updated_at: string
        }
        Insert: {
          billing_month: string
          created_at?: string
          id?: string
          issue_date?: string
          manager_name?: string | null
          team_name?: string | null
          memo?: string | null
          review_comment?: string | null
          owner_user_id?: string | null
          paid_at?: string | null
          shipper_id: string
          status?: Database["public"]["Enums"]["billing_status"]
          total_amount?: number
          total_supply?: number
          total_vat?: number
          updated_at?: string
        }
        Update: {
          billing_month?: string
          created_at?: string
          id?: string
          issue_date?: string
          manager_name?: string | null
          team_name?: string | null
          memo?: string | null
          review_comment?: string | null
          owner_user_id?: string | null
          paid_at?: string | null
          shipper_id?: string
          status?: Database["public"]["Enums"]["billing_status"]
          total_amount?: number
          total_supply?: number
          total_vat?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "billings_shipper_id_fkey"
            columns: ["shipper_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      companies: {
        Row: {
          business_no: string | null
          contact_email: string | null
          contact_person: string | null
          contact_phone: string | null
          created_at: string
          created_by: string | null
          erp_vendor_code: string | null
          id: string
          is_active: boolean
          name: string
          reviewed_at: string | null
          reviewed_by: string | null
          type: Database["public"]["Enums"]["company_type"]
          updated_at: string
        }
        Insert: {
          business_no?: string | null
          contact_email?: string | null
          contact_person?: string | null
          contact_phone?: string | null
          created_at?: string
          created_by?: string | null
          erp_vendor_code?: string | null
          id?: string
          is_active?: boolean
          name: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          type: Database["public"]["Enums"]["company_type"]
          updated_at?: string
        }
        Update: {
          business_no?: string | null
          contact_email?: string | null
          contact_person?: string | null
          contact_phone?: string | null
          created_at?: string
          created_by?: string | null
          erp_vendor_code?: string | null
          id?: string
          is_active?: boolean
          name?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          type?: Database["public"]["Enums"]["company_type"]
          updated_at?: string
        }
        Relationships: [        ]
      }
      profiles: {
        Row: {
          created_at: string
          display_name: string
          email: string | null
          id: string
          is_active: boolean
          role: Database["public"]["Enums"]["app_role"]
          team_name: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          display_name?: string
          email?: string | null
          id: string
          is_active?: boolean
          role?: Database["public"]["Enums"]["app_role"]
          team_name?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          display_name?: string
          email?: string | null
          id?: string
          is_active?: boolean
          role?: Database["public"]["Enums"]["app_role"]
          team_name?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      purchase_invoices: {
        Row: {
          approval_no: string | null
          created_at: string
          id: string
          issue_date: string
          item_name: string | null
          matched_company_id: string | null
          ocr_raw: Json | null
          planned_billing_month: string | null
          planned_sales_amount: number | null
          shipper_id: string | null
          source_file_url: string | null
          wf_file_url: string | null
          supplier_business_no: string | null
          supplier_name: string
          supply_amount: number
          total_amount: number
          updated_at: string
          vat_amount: number
        }
        Insert: {
          approval_no?: string | null
          created_at?: string
          id?: string
          issue_date: string
          item_name?: string | null
          matched_company_id?: string | null
          ocr_raw?: Json | null
          planned_billing_month?: string | null
          planned_sales_amount?: number | null
          shipper_id?: string | null
          source_file_url?: string | null
          wf_file_url?: string | null
          supplier_business_no?: string | null
          supplier_name: string
          supply_amount?: number
          total_amount?: number
          updated_at?: string
          vat_amount?: number
        }
        Update: {
          approval_no?: string | null
          created_at?: string
          id?: string
          issue_date?: string
          item_name?: string | null
          matched_company_id?: string | null
          ocr_raw?: Json | null
          planned_billing_month?: string | null
          planned_sales_amount?: number | null
          shipper_id?: string | null
          source_file_url?: string | null
          wf_file_url?: string | null
          supplier_business_no?: string | null
          supplier_name?: string
          supply_amount?: number
          total_amount?: number
          updated_at?: string
          vat_amount?: number
        }
        Relationships: [
          {
            foreignKeyName: "purchase_invoices_matched_company_id_fkey"
            columns: ["matched_company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      [_ in never]: never
    }
    Enums: {
      app_role: "admin" | "user"
      billing_status: "draft" | "review" | "rejected" | "pending_payment" | "paid"
      company_type:
        | "shipper"
        | "logistics"
        | "transport"
        | "warehouse"
        | "forwarder"
      cost_category:
        | "transport"
        | "warehouse"
        | "forwarding"
        | "customs"
        | "other"
      payment_type: "direct" | "virtual_account"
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
      app_role: ["admin", "user"],
      billing_status: ["draft", "review", "rejected", "pending_payment", "paid"],
      company_type: [
        "shipper",
        "logistics",
        "transport",
        "warehouse",
        "forwarder",
      ],
      cost_category: [
        "transport",
        "warehouse",
        "forwarding",
        "customs",
        "other",
      ],
      payment_type: ["direct", "virtual_account"],
    },
  },
} as const
