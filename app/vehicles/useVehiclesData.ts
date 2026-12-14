// app/vehicles/useVehiclesData.ts — fleet dashboard data layer: one bounded load of
// /api/vehicles/dashboard (register + server-computed countdowns, worst first),
// plus the small mutations. A mutation refetches the dashboard quietly.
'use client';

import { api } from '@/lib/apiClient';
import { useApiList } from '@/lib/useApiList';
import type { ServicePlan, Vehicle, VehicleReading, VehicleService } from './types';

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
