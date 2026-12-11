import React, { useState, useEffect } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import axios from 'axios';
import { Header } from '../components/Header';
import { StatusStepper } from '../components/StatusStepper';
import { FindingsSummary } from '../components/FindingsSummary';
import { SandboxTerminal } from '../components/SandboxTerminal';
import { RepoChatbot } from '../components/RepoChatbot';
import { useSocket } from '../context/SocketContext';

export const AnalysisView = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { socket } = useSocket();

  const [analysis, setAnalysis] = useState(null);
  const [loading, setLoading] = useState(true);
  const [rerunning, setRerunning] = useState(false);

  const fetchAnalysis = async () => {
    try {
      const res = await axios.get(`/api/analyses/${id || 'latest'}`);
      setAnalysis(res.data);
    } catch (err) {
      console.error(err);
      setAnalysis({ empty: true });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAnalysis();
  }, [id]);

  // Poll while scan is running (covers direct fallback pipeline when BullMQ/Socket.io events aren't emitted)
  useEffect(() => {
    if (!analysis?._id || analysis.status === 'completed' || analysis.status === 'failed') return;
    const timer = setInterval(() => {
      fetchAnalysis();
    }, 2000);
    return () => clearInterval(timer);
  }, [analysis?._id, analysis?.status]);

  // Socket.io Real-Time Room & Event Listener
  useEffect(() => {
    if (!socket || !analysis?._id) return;

    socket.emit('join:analysis', analysis._id);

    const handleStatusUpdate = (data) => {
      console.log('[Socket.io] Analysis update:', data);
      setAnalysis((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          status: data.stage || prev.status,
          score: data.score !== undefined ? data.score : prev.score,
          scoreDelta: data.scoreDelta !== undefined ? data.scoreDelta : prev.scoreDelta,
          findings: data.findings || prev.findings,
        };
      });
    };

    socket.on('analysis:status', handleStatusUpdate);

    return () => {
      socket.emit('leave:analysis', analysis._id);
      socket.off('analysis:status', handleStatusUpdate);
    };
  }, [socket, analysis?._id]);

  const handleRerun = async () => {
    if (!analysis?.repoId) return;
    setRerunning(true);
    try {
      const isFullRepoScan = analysis.prTitle === 'Repository Security Scan';
      const res = await axios.post('/api/analysis/trigger', {
        repoId: analysis.repoId,
        commitHash: isFullRepoScan ? undefined : analysis.commitHash,
        branch: analysis.branch,
        prNumber: analysis.prNumber,
        prTitle: analysis.prTitle,
        scanScope: isFullRepoScan ? 'repo' : 'diff',
      });
      if (res.data?.analysisId && res.data.analysisId !== analysis._id) {
        navigate(`/analysis/${res.data.analysisId}`);
      } else {
        setTimeout(() => {
          fetchAnalysis();
        }, 1000);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setRerunning(false);
    }
  };

  const handleApplyPatch = async (findingId) => {
    if (!analysis?._id) return;
    try {
      const res = await axios.post(`/api/analysis/${analysis._id}/apply-patch`, { findingId });
      setAnalysis(res.data.analysis);
    } catch (err) {
      console.error(err);
    }
  };

  const handleDismissFinding = async (findingId) => {
    if (!analysis?._id) return;
    try {
      const res = await axios.post(`/api/analysis/${analysis._id}/dismiss`, { findingId });
      setAnalysis(res.data.analysis);
    } catch (err) {
      console.error(err);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0A0A0F] text-[#EDEDF0]">
        <Header />
        <div className="pt-32 flex flex-col items-center justify-center gap-3 text-center">
          <span className="w-5 h-5 border-2 border-[#2563eb]/30 border-t-[#2563eb] rounded-full animate-spin"></span>
          <span className="text-xs font-sans text-[#888896]">Loading audit workbench...</span>
        </div>
      </div>
    );
  }

  // Clean empty state when no analysis exists
  if (!analysis || analysis.empty || !analysis._id) {
    return (
      <div className="min-h-screen bg-[#0A0A0F] text-[#EDEDF0] font-sans antialiased">
        <Header />
        <div className="pt-32 flex flex-col items-center justify-center p-6 text-center">
          <div className="w-14 h-14 rounded-2xl bg-[#111118] flex items-center justify-center border border-[#1E1E2A] mb-4 text-[#888896]">
            <span className="material-symbols-outlined text-[28px]">analytics</span>
          </div>
          <h2 className="text-lg font-semibold text-[#EDEDF0] mb-2">
            No analysis performed yet
          </h2>
          <p className="text-sm text-[#888896] max-w-md mb-6 leading-relaxed">
            Link a public repository and trigger an audit on a commit or pull request to inspect unified diffs, AST evaluation, and security findings.
          </p>
          <Link
            to="/"
            className="px-4 py-2 rounded-xl bg-[#2563eb] hover:bg-[#1d4ed8] text-white font-sans text-sm font-medium transition-colors flex items-center gap-2 shadow-sm"
          >
            <span className="material-symbols-outlined text-[16px]">home</span>
            <span>Return to home</span>
          </Link>
        </div>
      </div>
    );
  }

  const criticalCount = analysis.findings?.filter((f) => f.severity === 'critical').length || 0;
  const warningCount = analysis.findings?.filter((f) => f.severity === 'warning').length || 0;
  const noticeCount = analysis.findings?.filter((f) => f.severity === 'notice').length || 0;

  return (
    <div className="min-h-screen bg-[#0A0A0F] text-[#EDEDF0] font-sans antialiased">
      <Header />

      <main className="w-full min-h-screen pt-14 bg-[#0A0A0F] flex flex-col">
          {/* Top Workspace Context Header */}
          <div className="w-full bg-[#0A0A0F]/90 backdrop-blur-md border-b border-[#1E1E2A] px-6 py-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex flex-col gap-1 min-w-0">
                {/* Breadcrumb */}
                <nav aria-label="Breadcrumb" className="flex items-center gap-2 font-sans text-sm text-[#888896]">
                  {analysis.repoName && (
                    <>
                      <Link to={`/repos/${analysis.repoId}`} className="hover:text-[#EDEDF0] text-[#888896] transition-colors">
                        {analysis.repoName}
                      </Link>
                      <span className="text-[#5F5F70] select-none">›</span>
                    </>
                  )}
                  <span className="text-[#EDEDF0] font-medium truncate">
                    {analysis.prTitle || (analysis.commitHash ? `Commit ${analysis.commitHash.slice(0, 7)}` : 'Analysis')}
                  </span>
                </nav>

                {/* Commit Metadata */}
                <div className="flex items-center gap-2 font-sans text-xs text-[#888896]">
                  {analysis.commitHash && (
                    <span className="font-mono text-xs text-blue-400 font-medium">
                      {analysis.commitHash.slice(0, 7)}
                    </span>
                  )}
                  {analysis.author && (
                    <>
                      <span className="text-[#5F5F70]">·</span>
                      <span>{analysis.author}</span>
                    </>
                  )}
                  {analysis.branch && (
                    <>
                      <span className="text-[#5F5F70]">·</span>
                      <span className="font-mono text-xs text-[#888896]">{analysis.branch}</span>
                    </>
                  )}
                </div>
              </div>

              {/* Action Button */}
              <div className="flex items-center gap-3 shrink-0">
                <button
                  onClick={handleRerun}
                  disabled={rerunning}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#111118] border border-[#1E1E2A] hover:border-[#2563eb]/40 text-[#EDEDF0] font-sans text-xs rounded-lg transition-colors disabled:opacity-50"
                  id="reanalyze-btn"
                >
                  <span
                    className={`material-symbols-outlined text-[15px] text-[#888896] ${
                      rerunning ? 'animate-spin' : ''
                    }`}
                  >
                    refresh
                  </span>
                  <span>{rerunning ? 'Analyzing...' : 'Re-analyze'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Execution Pipeline Status Stepper - Only shown while in-progress */}
          {analysis.status && analysis.status !== 'completed' && (
            <StatusStepper
              status={analysis.status}
              stageDurations={analysis.stageDurations || {}}
            />
          )}

          {/* Main Inspection Workbench: Findings Summary & Sandbox Terminal */}
          <div className="w-full max-w-6xl mx-auto p-6 flex flex-col gap-6">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold text-[#EDEDF0]">
                  Analysis results & findings
                </h2>
                <p className="text-xs text-[#888896]">
                  {analysis.findings?.length || 0} findings evaluated across AST static graph and sandbox run
                </p>
              </div>

              {analysis.repoId && (
                <Link
                  to={`/repos/${analysis.repoId}`}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#2563eb] text-white font-sans text-xs font-medium hover:bg-[#1d4ed8] transition-colors self-start sm:self-auto shadow-sm"
                >
                  <span className="material-symbols-outlined text-[15px]">chat</span>
                  <span>Ask chatbot about this audit</span>
                </Link>
              )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <FindingsSummary
                criticalCount={criticalCount}
                warningCount={warningCount}
                noticeCount={noticeCount}
                cweChecklist={analysis.cweChecklist || []}
              />
              <SandboxTerminal
                logs={analysis.sandboxOutput?.logs || []}
                isRunning={analysis.status === 'sandbox_running'}
              />
            </div>

            {analysis.summary && (
              <div className="p-4 rounded-xl border border-[#1E1E2A] bg-[#111118] flex items-start gap-3">
                <span className="material-symbols-outlined text-[18px] text-blue-400 mt-0.5 shrink-0">
                  verified_user
                </span>
                <div className="text-xs text-[#EDEDF0] leading-relaxed">
                  {analysis.summary}
                </div>
              </div>
            )}

            {/* Security Findings List */}
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-[#EDEDF0]">
                  Security Findings
                </h3>
                <span className="text-xs text-[#888896]">
                  {analysis.findings?.length || 0} detected
                </span>
              </div>

              {!analysis.findings || analysis.findings.length === 0 ? (
                <div className="p-6 rounded-xl border border-[#1E1E2A] bg-[#111118] text-center text-xs text-[#888896]">
                  {analysis.status === 'completed'
                    ? 'No vulnerabilities or policy violations detected.'
                    : 'Security scan in progress — findings will appear here once completed.'}
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  {analysis.findings.map((f, idx) => {
                    const findingKey = f._id || f.id || idx;
                    const sevStyle =
                      f.severity === 'critical'
                        ? 'bg-red-500/10 text-red-400 border-red-500/20'
                        : f.severity === 'warning'
                        ? 'bg-amber-500/10 text-amber-300 border-amber-500/20'
                        : 'bg-[#1E1E2A] text-[#888896] border-[#2A2A38]';

                    return (
                      <div
                        key={findingKey}
                        className="p-4 rounded-xl border border-[#1E1E2A] bg-[#111118] flex flex-col gap-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2 min-w-0">
                            <span className={`px-2 py-0.5 rounded-md border text-[11px] font-medium uppercase ${sevStyle}`}>
                              {f.severity || 'notice'}
                            </span>
                            {f.rule && (
                              <span className="px-2 py-0.5 rounded-md bg-[#0A0A0F] border border-[#1E1E2A] font-mono text-[11px] text-blue-400">
                                {f.rule}
                              </span>
                            )}
                            <span className="text-sm font-medium text-[#EDEDF0] truncate">
                              {f.title}
                            </span>
                          </div>

                          <div className="flex items-center gap-2 shrink-0 text-xs">
                            {f.file && (
                              <span className="font-mono text-[11px] text-[#888896]">
                                {f.file}{f.line ? `:${f.line}` : ''}
                              </span>
                            )}
                            {f.status && f.status !== 'open' && (
                              <span className="px-2 py-0.5 rounded bg-[#1E1E2A] text-[11px] text-[#888896] capitalize">
                                {f.status}
                              </span>
                            )}
                          </div>
                        </div>

                        {f.finding && (
                          <p className="text-xs text-[#888896] leading-relaxed">
                            {f.finding}
                          </p>
                        )}

                        {f.suggestedPatch && (
                          <pre className="p-3 rounded-lg bg-[#0A0A0F] border border-[#1E1E2A] overflow-x-auto font-mono text-[11px] text-[#EDEDF0] leading-relaxed">
                            <code>{f.suggestedPatch}</code>
                          </pre>
                        )}

                        {(!f.status || f.status === 'open') && (
                          <div className="flex items-center gap-2 pt-1">
                            <button
                              onClick={() => handleApplyPatch(f._id || f.id)}
                              className="px-2.5 py-1 rounded-lg bg-[#2563eb]/15 hover:bg-[#2563eb]/25 border border-[#2563eb]/30 text-blue-400 text-xs font-medium transition-colors"
                            >
                              Apply patch
                            </button>
                            <button
                              onClick={() => handleDismissFinding(f._id || f.id)}
                              className="px-2.5 py-1 rounded-lg bg-[#0A0A0F] hover:bg-[#1E1E2A] border border-[#1E1E2A] text-[#888896] text-xs transition-colors"
                            >
                              Dismiss
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </main>

      {/* Docked Repo Assistant Chatbot */}
      <RepoChatbot
        repoId={analysis.repoId}
        analysisId={analysis._id}
        repoName={analysis.repoName || 'Repository'}
        prNumber={analysis.prNumber || null}
      />
    </div>
  );
};
