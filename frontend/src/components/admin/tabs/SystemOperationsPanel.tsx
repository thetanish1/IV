"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Shield,
  Network,
  Cpu,
  RefreshCw,
  Play,
  Trash2,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  Database,
  Zap,
} from "lucide-react";
import { apiRequest } from "@/lib/api-client";

interface SystemHealthSnapshot {
  timestamp: string;
  environment: string;
  uptime_seconds: number;
  security: {
    security_headers_enabled: boolean;
    rate_limit_enabled: boolean;
    max_request_body_bytes: number;
    rate_limiter: {
      tracked_clients: number;
      max_clients: number;
      total_allowed: number;
      total_blocked: number;
    };
    login_guard: {
      tracked_pairs: number;
      active_lockouts: number;
      total_lockouts: number;
      threshold: number;
      lockout_seconds: number;
    };
    recent_events: {
      timestamp: string;
      type: string;
      path: string;
      client_ip: string;
      detail: string;
    }[];
  };
  network: {
    gzip_min_bytes: number;
    database_pool: Record<string, any>;
    response_cache: {
      enabled: boolean;
      entries: number;
      maxsize: number;
      default_ttl_seconds: number;
      hits: number;
      misses: number;
      hit_rate_percent: number;
    };
    circuit_breakers: Record<
      string,
      {
        name: string;
        state: string;
        failure_count: number;
        success_count: number;
        recovery_remaining_s: number;
        last_error?: string | null;
      }
    >;
  };
  automation: {
    enabled: boolean;
    running: boolean;
    started_at?: string | null;
    uptime_seconds: number;
    jobs: {
      name: string;
      description: string;
      interval_seconds: number;
      run_count: number;
      error_count: number;
      last_run_at?: string | null;
      last_status: string;
      last_duration_ms: number;
      last_summary: string;
      last_error?: string | null;
    }[];
  };
}

export default function SystemOperationsPanel() {
  const [health, setHealth] = useState<SystemHealthSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [runningJob, setRunningJob] = useState<string | null>(null);
  const [flushingCache, setFlushingCache] = useState(false);

  const loadHealth = useCallback(async () => {
    setErrorMsg(null);
    try {
      const data = await apiRequest<SystemHealthSnapshot>("/admin/system/health", {}, 15000, 0);
      setHealth(data);
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to load system telemetry.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHealth();
    const timer = setInterval(loadHealth, 30000);
    return () => clearInterval(timer);
  }, [loadHealth]);

  const handleRunJob = async (jobName: string) => {
    setRunningJob(jobName);
    try {
      await apiRequest(`/admin/system/automation/${jobName}/run`, { method: "POST" });
      await loadHealth();
    } catch (err: any) {
      alert(err?.message || "Failed to run automation job.");
    } finally {
      setRunningJob(null);
    }
  };

  const handleFlushCache = async () => {
    setFlushingCache(true);
    try {
      await apiRequest("/admin/system/cache/flush", { method: "POST" });
      await loadHealth();
    } catch (err: any) {
      alert(err?.message || "Failed to flush response cache.");
    } finally {
      setFlushingCache(false);
    }
  };

  return (
    <div className="bg-white dark:bg-[#18181B] border border-gray-200 dark:border-[#27272A] p-6 rounded-2xl space-y-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-blue-50 dark:bg-blue-500/10 border border-blue-200 dark:border-blue-500/20 text-blue-600 dark:text-blue-400">
            <Cpu className="w-5 h-5" />
          </div>
          <div>
            <h4 className="text-base font-bold text-gray-900 dark:text-white">
              Security, Network Scaling &amp; Automation Controls
            </h4>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Live rate-limiting guardrails, DB connection pool, TTL cache, circuit breakers, and scheduled background jobs.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleFlushCache}
            disabled={flushingCache}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 dark:bg-amber-500/10 dark:hover:bg-amber-500/20 dark:text-amber-300 dark:border-amber-500/30 flex items-center gap-1.5 disabled:opacity-50"
          >
            {flushingCache ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
            Flush Cache
          </button>

          <button
            type="button"
            onClick={loadHealth}
            disabled={loading}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-gray-100 hover:bg-gray-200 text-gray-800 dark:bg-[#222226] dark:hover:bg-[#2A2A30] dark:text-gray-200 border border-gray-200 dark:border-[#2E2E33] flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {loading && !health ? (
        <div className="py-10 flex items-center justify-center gap-2 text-xs text-gray-500 dark:text-gray-400">
          <Loader2 className="w-4 h-4 animate-spin" /> Loading runtime security and scaling metrics...
        </div>
      ) : health ? (
        <>
          {/* Top 3 Pillars Summary */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div className="p-4 rounded-xl bg-gray-50 dark:bg-[#1F1F23] border border-gray-200 dark:border-[#2E2E33] space-y-2">
              <div className="flex items-center justify-between font-semibold text-gray-700 dark:text-gray-300">
                <span>Security Shield</span>
                <Shield className="w-4 h-4 text-emerald-500" />
              </div>
              <div className="text-sm font-bold text-gray-900 dark:text-white">
                {health.security.rate_limit_enabled ? "Rate Limiter Active" : "Rate Limiter Paused"}
              </div>
              <div className="space-y-0.5 text-[11px] text-gray-500 dark:text-gray-400">
                <div>
                  Requests Allowed / Blocked: {health.security.rate_limiter.total_allowed} /{" "}
                  <span className="font-semibold text-amber-600 dark:text-amber-400">
                    {health.security.rate_limiter.total_blocked}
                  </span>
                </div>
                <div>
                  Active Auth Lockouts: {health.security.login_guard.active_lockouts} (Threshold:{" "}
                  {health.security.login_guard.threshold})
                </div>
                <div>
                  Max Payload Cap: {Math.round(health.security.max_request_body_bytes / (1024 * 1024))} MB • OWASP Headers:{" "}
                  {health.security.security_headers_enabled ? "On" : "Off"}
                </div>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-gray-50 dark:bg-[#1F1F23] border border-gray-200 dark:border-[#2E2E33] space-y-2">
              <div className="flex items-center justify-between font-semibold text-gray-700 dark:text-gray-300">
                <span>Network &amp; Cache</span>
                <Network className="w-4 h-4 text-blue-500" />
              </div>
              <div className="text-sm font-bold text-gray-900 dark:text-white">
                Cache Hit Rate: {health.network.response_cache.hit_rate_percent}%
              </div>
              <div className="space-y-0.5 text-[11px] text-gray-500 dark:text-gray-400">
                <div>
                  Cached Entries: {health.network.response_cache.entries} / {health.network.response_cache.maxsize} (TTL{" "}
                  {health.network.response_cache.default_ttl_seconds}s)
                </div>
                <div>GZip Compression: &ge; {health.network.gzip_min_bytes} bytes</div>
                <div className="flex items-center gap-1">
                  <Database className="w-3 h-3" />
                  <span>
                    Pool: {health.network.database_pool.dialect} ({health.network.database_pool.pool_class}
                    {health.network.database_pool.size !== undefined
                      ? `, size=${health.network.database_pool.size}, out=${health.network.database_pool.checkedout ?? 0}`
                      : ""}
                    )
                  </span>
                </div>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-gray-50 dark:bg-[#1F1F23] border border-gray-200 dark:border-[#2E2E33] space-y-2">
              <div className="flex items-center justify-between font-semibold text-gray-700 dark:text-gray-300">
                <span>Automation &amp; Breakers</span>
                <Zap className="w-4 h-4 text-purple-500" />
              </div>
              <div className="text-sm font-bold text-gray-900 dark:text-white">
                {health.automation.running ? "Scheduler Running" : "Scheduler Idle"} ({health.automation.jobs.length} Jobs)
              </div>
              <div className="space-y-1 text-[11px] text-gray-500 dark:text-gray-400">
                <div>Uptime: {health.uptime_seconds}s</div>
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {Object.values(health.network.circuit_breakers).map((cb) => (
                    <span
                      key={cb.name}
                      className={`px-2 py-0.5 rounded font-mono text-[10px] border ${
                        cb.state === "CLOSED"
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/30"
                          : "bg-red-50 text-red-700 border-red-200 dark:bg-red-500/10 dark:text-red-300 dark:border-red-500/30"
                      }`}
                    >
                      {cb.name}: {cb.state}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Background Automation Jobs Table */}
          <div className="space-y-2">
            <h5 className="text-xs font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400">
              Automated Maintenance &amp; Health Jobs
            </h5>
            <div className="divide-y divide-gray-200 dark:divide-[#27272A] border border-gray-200 dark:border-[#2E2E33] rounded-xl overflow-hidden">
              {health.automation.jobs.map((job) => (
                <div
                  key={job.name}
                  className="p-3.5 bg-gray-50/70 dark:bg-[#1A1A1E] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono font-bold text-gray-900 dark:text-white">{job.name}</span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold inline-flex items-center gap-1 ${
                          job.last_status === "ok"
                            ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                            : job.last_status === "error"
                            ? "bg-red-50 text-red-700 dark:bg-red-500/15 dark:text-red-300"
                            : "bg-gray-200 text-gray-700 dark:bg-[#27272A] dark:text-gray-300"
                        }`}
                      >
                        {job.last_status === "ok" && <CheckCircle2 className="w-3 h-3" />}
                        {job.last_status} • {job.last_duration_ms}ms
                      </span>
                      <span className="text-[11px] text-gray-500 dark:text-gray-400">
                        every {job.interval_seconds}s • runs: {job.run_count}
                      </span>
                    </div>
                    <p className="text-[11px] text-gray-600 dark:text-gray-400">{job.last_summary}</p>
                  </div>

                  <button
                    type="button"
                    disabled={runningJob === job.name}
                    onClick={() => handleRunJob(job.name)}
                    className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-semibold flex items-center gap-1.5 shrink-0 disabled:opacity-50"
                  >
                    {runningJob === job.name ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Play className="w-3.5 h-3.5" />
                    )}
                    Run Now
                  </button>
                </div>
              ))}
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
