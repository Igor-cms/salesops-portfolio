export interface Deal {
  id: string;
  pipedrive_id: string;
  title: string | null;
  amount: number | null;
  status: string | null;
  stage_id: string | null;
  pipeline_id: string | null;
  organization_name: string | null;
  expected_close_date: string | null;
  owner_email: string | null;
  person_name: string | null;
  person_email: string | null;
  person_phone: string | null;
  won_date?: string | null;
}

export interface Stage {
  id: string;
  name: string;
  order: number;
  pipelineId?: string | null;
}

export interface Organization {
  id: string;
  pipedrive_id: string;
  name: string;
  address: string | null;
  address_locality: string | null;
  address_country: string | null;
  address_postal_code: string | null;
  cc_email: string | null;
  owner_email: string | null;
  people_count: number | null;
  open_deals_count: number | null;
  won_deals_count: number | null;
  lost_deals_count: number | null;
  activities_count: number | null;
  next_activity_date: string | null;
  last_activity_date: string | null;
  add_time: string | null;
  update_time: string | null;
}
