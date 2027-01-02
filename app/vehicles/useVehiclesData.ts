// app/vehicles/useVehiclesData.ts — fleet dashboard data layer: one bounded load of
// /api/vehicles/dashboard (register + server-computed countdowns, worst first),
// plus the small mutations. A mutation refetches the dashboard quietly.
'use client';

import { api } from '@/lib/apiClient';
import { useApiList } from '@/lib/useApiList';
import type { ServicePlan, ServiceStatus, Vehicle, VehicleReading, VehicleService } from './types';
import type { VehicleChangedRow } from './calcVehicleMonth';

const DASHBOARD = '/api/vehicles/dashboard';

export async function createVehicle(payload: object): Promise<Vehicle> {
  return api.post<Vehicle>('/api/vehicles', payload);
}
export async function updateVehicle(id: number, payload: object): Promise<Vehicle> {
  return api.patch<Vehicle>(`/api/vehicles/${id}`, payload);
}
export async function deleteVehicle(id: number): Promise<void> {
  await api.delete(`/api/vehicles/${id}`);
}
export async function getReadings(vehicleId: number): Promise<VehicleReading[]> {
  return api.get<VehicleReading[]>(`/api/vehicles/${vehicleId}/readings`);
}
export async function createReading(vehicleId: number, payload: object): Promise<VehicleReading> {
  return api.post<VehicleReading>(`/api/vehicles/${vehicleId}/readings`, payload);
}
export async function getServices(vehicleId: number): Promise<VehicleService[]> {
  return api.get<VehicleService[]>(`/api/vehicles/${vehicleId}/services`);
}
export async function createService(vehicleId: number, payload: object): Promise<VehicleService> {
  return api.post<VehicleService>(`/api/vehicles/${vehicleId}/services`, payload);
}
export async function getServicePlans(): Promise<ServicePlan[]> {
  return api.get<ServicePlan[]>('/api/vehicles/service-plans');
}
export async function upsertServicePlan(vehicleType: string, payload: object): Promise<ServicePlan> {
  return api.put<ServicePlan>(`/api/vehicles/service-plans/${encodeURIComponent(vehicleType)}`, payload);
}

/** One unit of the Month payload: vehicle, raw in-month rows, per-meter predecessors, plan, countdown. */
export interface VehicleMonthUnitPayload {
  vehicle: Vehicle;
  readings: VehicleReading[];
  predecessor_km: { date: string; value: number } | null;
  predecessor_hours: { date: string; value: number } | null;
  plan: ServicePlan | null;
  service: ServiceStatus | null;
}

export interface VehicleMonthPayload { month: string; days_in_month: number; units: VehicleMonthUnitPayload[] }

export type VehicleDayOutcomeStatus = 'saved' | 'needs_correction' | 'conflict' | 'error';

export interface VehicleDayOutcome {
  vehicle_id: number;
  status: VehicleDayOutcomeStatus;
  message?: string;
  odometer_km?: number | null;
  engine_hours?: number | null;
}

/** One bounded fleet read for the Month grid. Throws on failure — never an empty month. */
export async function loadVehicleMonth(month: string): Promise<VehicleMonthPayload> {
  const r = await api.get<VehicleMonthPayload>(`/api/vehicles/readings/month?month=${month}`);
  if (!r || !Array.isArray(r.units)) throw new Error('Month readings returned an unexpected response.');
  return r;
}

/**
 * One date for the fleet in a single save, meters entered only (a blank meter is
 * never sent, so it can never erase the other meter or zero it). Returns the
 * server's per-row outcomes; throws only when the request itself failed, in
 * which case the caller reconciles against saved rows before retrying.
 */
export async function saveVehicleDayBatch(date: string, rows: VehicleChangedRow[]): Promise<VehicleDayOutcome[]> {
  const r = await api.post<{ outcomes?: VehicleDayOutcome[] }>('/api/vehicles/readings/day/batch', { date, readings: rows });
  if (!Array.isArray(r?.outcomes)) throw new Error('The save returned an unexpected response.');
  return r.outcomes;
}

export function useVehiclesData() {
  const list = useApiList<Vehicle>(DASHBOARD);
  return {
    vehicles: list.items,
    loading: list.loading,
    loaded: list.loaded,
    error: list.error,
    errorStatus: list.errorStatus,
    updatedAt: list.updatedAt,
    loadData: list.refetch,
  };
}
