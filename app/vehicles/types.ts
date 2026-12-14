// app/vehicles/types.ts — fleet register shapes (Experimental B1).

export type ServiceState = 'due' | 'soon' | 'ok' | 'no_reading' | 'no_plan';

export interface ServiceStatus {
  vehicle_id: number;
  current_km: number | null;
  current_hours: number | null;
  service_recorded: boolean;
  km_left: number | null;
  hours_left: number | null;
  days_left: number | null;
  km_pct_left: number | null;
  hours_pct_left: number | null;
  worst_dimension: 'km' | 'hours' | 'months' | null;
  licence_days: number | null;
  roadworthy_days: number | null;
  state: ServiceState;
}

export interface Vehicle {
  id: number;
  fleet_number: string;
  plate: string | null;
  make_model: string | null;
  vehicle_type: string;
  department: string | null;
  driver_id: number | null;
  status: string;
  licence_expiry: string | null;
  roadworthy_expiry: string | null;
  notes: string | null;
  created_at?: string;
  updated_at?: string;
  service?: ServiceStatus;
}

export interface VehicleReading {
  id: number;
  vehicle_id: number;
  reading_date: string;
  odometer_km: number | null;
  engine_hours: number | null;
  recorded_by: string | null;
  notes: string | null;
}

export interface VehicleService {
  id: number;
  vehicle_id: number;
  service_date: string;
  odometer_km: number | null;
  engine_hours: number | null;
  description: string | null;
}

export interface ServicePlan {
  id: number;
  vehicle_type: string;
  service_km_interval: number | null;
  service_hours_interval: number | null;
  service_months_interval: number | null;
}

export interface VehicleForm {
  fleet_number: string;
  plate: string;
  make_model: string;
  vehicle_type: string;
  department: string;
  driver_id: string;
  status: string;
  licence_expiry: string;
  roadworthy_expiry: string;
  notes: string;
}
