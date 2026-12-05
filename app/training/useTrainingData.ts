// app/training/useTrainingData.ts — the training register's data-fetching layer:
// record CRUD plus a hook wrapping the 3-resource (certs/compliance rate/due
// refreshers) load behind Promise.allSettled and a single loading/refreshing flag —
// ppe-shaped unified load cycle. Split out of page.tsx as part of the standing
// "decompose on touch" convention.
'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/apiClient';
import { retryTransient } from '@/lib/transientRetry';
import { useAutoRefresh } from '@/lib/useAutoRefresh';
import type { BulkPersonOverride, BulkSharedDetails, BulkSubmitResponse, Certification, ComplianceReport, RefresherItem } from './types';

export async function createCertification(fd: FormData) {
  return api.post('/api/training', fd);
}

export async function createBulkCertifications(shared: BulkSharedDetails, people: BulkPersonOverride[]) {
  // The server still requires the legacy training date: the completion date is
  // its modern key, falling back to the start date when only that is known.
  const keyDate = shared.completion_date || shared.start_date;
  return api.post<BulkSubmitResponse>('/api/training/bulk', {
    certification_name: shared.certification_name,
    provider: shared.provider,
    training_date: keyDate,
    ...(shared.start_date ? { start_date: shared.start_date } : {}),
    ...(shared.completion_date ? { completion_date: shared.completion_date } : {}),
    ...(shared.grade ? { grade: shared.grade } : {}),
    ...(shared.details ? { details: shared.details } : {}),
    ...(shared.trainers ? { trainers: shared.trainers } : {}),
    ...(shared.venue ? { venue: shared.venue } : {}),
    ...(shared.expiry_date ? { expiry_date: shared.expiry_date } : {}),
    required_refresher: shared.required_refresher,
    group_evidence_url: shared.group_evidence_url || undefined,
    items: people.map(p => ({
      employee_id: p.employee_id,
      ...(p.expiry_date ? { expiry_date: p.expiry_date } : {}),
      ...(p.required_refresher !== undefined ? { required_refresher: p.required_refresher } : {}),
      ...(p.provider !== undefined ? { provider: p.provider } : {}),
      ...(p.training_date ? { training_date: p.training_date } : {}),
      ...(p.start_date ? { start_date: p.start_date } : {}),
      ...(p.completion_date ? { completion_date: p.completion_date } : {}),
      ...(p.grade !== undefined ? { grade: p.grade } : {}),
      ...(p.details !== undefined ? { details: p.details } : {}),
      ...(p.trainers !== undefined ? { trainers: p.trainers } : {}),
      ...(p.venue !== undefined ? { venue: p.venue } : {}),
    })),
  });
}
export async function updateCertification(id: string | number, fd: FormData) {
  return api.put(`/api/training/${id}`, fd);
}
export async function deleteCertification(id: string | number) {
  return api.delete(`/api/training/${id}`);
}

export function useTrainingData() {
  const [certs, setCerts] = useState<Certification[]>([]);
  const [refreshers, setRefreshers] = useState<RefresherItem[]>([]);
  const [compliance, setCompliance] = useState<ComplianceReport>({ compliance_rate: 0, total_tracked: 0, non_compliant: 0 });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [registerUnavailable, setRegisterUnavailable] = useState(false);
  const [complianceUnavailable, setComplianceUnavailable] = useState(false);
  const [refreshersUnavailable, setRefreshersUnavailable] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  /** True while a load is unsettled; ticks skip while it holds. */
  const busyRef = useRef(false);
  /** Newer request wins (a manual read started during a background one). */
  const requestRef = useRef(0);
  /** Consecutive background failures; the error surfaces from the second one. */
  const quietFails = useRef(0);

  const fetchAll = useCallback(async (quiet = false, background = false) => {
    const requestId = ++requestRef.current;
    if (!background) {
      quietFails.current = 0;
      if (!quiet) setLoading(true);
      setRefreshing(true);
    }
    busyRef.current = true;
    try {
      const [certsRes, rateRes, refreshRes] = await Promise.allSettled([
        retryTransient(() => api.get<Certification[]>('/api/training')),
        retryTransient(() => api.get<ComplianceReport>('/api/training/reports/compliance_rate')),
        retryTransient(() => api.get<RefresherItem[]>('/api/training/reports/due_refreshers')),
      ]);
      if (requestId !== requestRef.current) return;
      if (certsRes.status === 'fulfilled') setCerts(certsRes.value);
      const failures = [certsRes, rateRes, refreshRes]
        .map((result, index) => result.status === 'rejected' ? {
          name: ['certifications', 'compliance', 'refreshers'][index],
          message: result.reason instanceof Error ? result.reason.message : String(result.reason),
        } : null)
        .filter((failure): failure is { name: string; message: string } => failure !== null);
      if (!background || failures.length === 0 || ++quietFails.current >= 2) {
        setRegisterUnavailable(certsRes.status === 'rejected');
        setComplianceUnavailable(rateRes.status === 'rejected');
        setRefreshersUnavailable(refreshRes.status === 'rejected');
        setError(failures.length ? `Could not load ${failures.map(failure => failure.name).join(', ')}: ${[...new Set(failures.map(failure => failure.message))].join('; ')}` : '');
      }
      if (failures.length === 0) quietFails.current = 0;
      // Merge onto the safe defaults instead of replacing outright — a response
      // succeeding with compliance_rate missing (not a full outage, already
      // reported separately) otherwise left compliance_rate undefined,
      // which rendered as the literal text "undefined%" on the page (found
      // live, 2026-08-29 UI audit).
      if (rateRes.status === 'fulfilled') setCompliance(prev => ({ ...prev, ...rateRes.value }));
      if (refreshRes.status === 'fulfilled') setRefreshers(refreshRes.value);
      setUpdatedAt(new Date());
    } catch (e) {
      if (requestId !== requestRef.current) return;
      if (!background || ++quietFails.current >= 2) setError(`Failed to load: ${(e as Error).message}`);
    }
    finally { if (requestId === requestRef.current) { busyRef.current = false; setLoading(false); setRefreshing(false); } }
  }, []);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  const backgroundFetch = useCallback(() => { void fetchAll(true, true); }, [fetchAll]);
  useAutoRefresh(backgroundFetch, { poll: false, isLoading: () => busyRef.current });

  return { certs, refreshers, compliance, loading, refreshing, error, setError, registerUnavailable, complianceUnavailable, refreshersUnavailable, updatedAt, fetchAll };
}
