import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { alertsApi, colleaguesApi, chatApi, calmDownApi } from '../services/api';
import { useAuth } from '../context/AuthContext';
import '../styles/alerts.css';

const SEV_ICONS = {
  CRITICAL: 'fa-circle-exclamation',
  HIGH: 'fa-triangle-exclamation',
  MODERATE: 'fa-circle-info',
  LOW: 'fa-info-circle',
  INFO: 'fa-info'
};

const TYPE_LABELS = {
  CRISIS_POST: 'Crisis Post',
  HIGH_ENERGY_POST: 'High Energy Post',
  CRISIS_CHAT: 'Crisis Chat',
  REPEAT_CRISIS: 'Repeat Crisis',
  ENERGY_SPIKE: 'Energy Spike',
  SYSTEM_EVENT: 'System Event'
};

function parseDateString(ds) {
  if (!ds) return null;
  if (ds instanceof Date) return ds;
  if (Array.isArray(ds)) {
    return new Date(ds[0], (ds[1] || 1) - 1, ds[2] || 1, ds[3] || 0, ds[4] || 0, ds[5] || 0);
  }
  const str = String(ds).trim();
  // If it already has explicit timezone indicators (Z, +08:00, -05:00), let Date parse it
  if (str.endsWith('Z') || /[+-]\d{2}:?\d{2}$/.test(str)) {
    const d = new Date(str);
    return isNaN(d.getTime()) ? null : d;
  }
  // Parse local date-time strings without treating as UTC (eliminating 8h/13h timezone distortion)
  const match = str.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?/);
  if (match) {
    const year = parseInt(match[1], 10);
    const month = parseInt(match[2], 10) - 1;
    const day = parseInt(match[3], 10);
    const hour = parseInt(match[4], 10);
    const min = parseInt(match[5], 10);
    const sec = parseInt(match[6] || '0', 10);
    const ms = parseInt((match[7] || '0').substring(0, 3).padEnd(3, '0'), 10);
    return new Date(year, month, day, hour, min, sec, ms);
  }
  const d = new Date(str);
  return isNaN(d.getTime()) ? null : d;
}

function timeAgo(ds) {
  if (!ds) return '';
  const d = parseDateString(ds);
  if (!d || isNaN(d.getTime())) return '';
  const n = new Date();
  const s = Math.floor((n - d) / 1000);
  if (s < 0) return 'just now';
  if (s < 60) return 'just now';
  if (s < 3600) return Math.floor(s / 60) + 'm ago';
  if (s < 86400) return Math.floor(s / 3600) + 'h ago';
  return Math.floor(s / 86400) + 'd ago';
}


export default function CrisisAlerts() {
  const navigate = useNavigate();
  const { fullName, username, updateBadge } = useAuth();

  // Active tab: 'needsAction' | 'inProgress' | 'declined' | 'history'
  const [activeTab, setActiveTab] = useState('needsAction');

  // Filters
  const [currentSevFilter, setCurrentSevFilter] = useState('ALL');
  const [currentProgressFilter, setCurrentProgressFilter] = useState('ALL');
  const [currentDeclinedFilter, setCurrentDeclinedFilter] = useState('ALL');
  const [currentHistoryFilter, setCurrentHistoryFilter] = useState('ALL');

  // Data
  const [stats, setStats] = useState({ active: 0, inProgress: 0, declined: 0, repeatedDeclined: 0, todayCritical: 0 });
  const [needsActionAlerts, setNeedsActionAlerts] = useState([]);
  const [inProgressAlerts, setInProgressAlerts] = useState([]);
  const [historyAlerts, setHistoryAlerts] = useState([]);
  const [sessionsMap, setSessionsMap] = useState({});
  const [colleagueList, setColleagueList] = useState([]);
  const [calmExercises, setCalmExercises] = useState([
    { exerciseCode: 'grounding-54321', title: '5-4-3-2-1 Sensory Grounding' },
    { exerciseCode: 'box-breathing-444', title: 'Slow Box Breathing' },
    { exerciseCode: 'muscle-relaxation-pmr', title: 'Progressive Muscle Release' },
    { exerciseCode: 'gratitude-3-good-things', title: '3 Good Things Reflection' },
    { exerciseCode: 'gentle-affirmations', title: 'Compassionate Grounding Reminders' }
  ]);

  // Unread tracker for Resolved History (Option A)
  const [lastSeenHistoryAt, setLastSeenHistoryAt] = useState(() => {
    try {
      const saved = localStorage.getItem('safespace_last_seen_resolved_history');
      if (saved) return parseInt(saved, 10);
      const now = Date.now();
      localStorage.setItem('safespace_last_seen_resolved_history', String(now));
      return now;
    } catch {
      return Date.now();
    }
  });

  // Helper: Effective Outreach Status with live session map fallback
  const getEffectiveOutreachStatus = useCallback(
    (a) => {
      const matchSession = (s) => {
        if (!s) return null;
        if (s.status === 'CARE_PACKAGE') return 'ALT_CARE_SENT';
        if (s.status === 'DECLINED') {
          return a.outreachStatus === 'ALT_CARE_SENT' ? 'ALT_CARE_SENT' : 'DECLINED';
        }
        if (s.status === 'ACTIVE' && !s.deletedByStudent) return 'ACTIVE';
        if (s.status === 'WAITING' && !s.deletedByStudent) return 'WAITING';
        if (s.status === 'INVITED' && !s.deletedByStudent) return 'INVITED';
        if (s.deletedByStudent || s.status === 'CLOSED') {
          if (a.outreachStatus === 'DECLINED' || a.outreachStatus === 'ALT_CARE_SENT') {
            return a.outreachStatus;
          }
          return 'CONCLUDED';
        }
        return null;
      };

      if (a.outreachStatus === 'ALT_CARE_SENT') {
        const sid = a.chatSessionId || (a.referenceType === 'CHAT' ? a.referenceId : null);
        const liveSess = sid ? sessionsMap[sid] : null;
        if (!liveSess || (liveSess.status !== 'ACTIVE' && liveSess.status !== 'WAITING' && liveSess.status !== 'INVITED')) {
          return 'ALT_CARE_SENT';
        }
      }

      const targetSessionId = a.chatSessionId || (a.referenceType === 'CHAT' ? a.referenceId : null);
      if (targetSessionId && sessionsMap[targetSessionId]) {
        const res = matchSession(sessionsMap[targetSessionId]);
        if (res) return res;
      }

      if (a.outreachStatus && a.outreachStatus !== 'NONE') {
        if (
          a.outreachStatus === 'CONCLUDED' ||
          a.outreachStatus === 'ACTIVE' ||
          a.outreachStatus === 'WAITING' ||
          a.outreachStatus === 'DECLINED' ||
          a.outreachStatus === 'ALT_CARE_SENT'
        ) {
          return a.outreachStatus;
        }
      }

      if (a.pseudonym && sessionsMap[a.pseudonym]) {
        const res = matchSession(sessionsMap[a.pseudonym]);
        if (res) return res;
      }

      if (a.outreachStatus && a.outreachStatus !== 'NONE') return a.outreachStatus;
      if (a.alertType === 'CRISIS_CHAT' || a.referenceType === 'CHAT') return 'WAITING';
      return 'NONE';
    },
    [sessionsMap]
  );

  // Student Context Map across all alerts: detects if a student already has an active session,
  // concluded session, pending invite, or recently declined outreach anywhere in the system
  // concluded session, pending invite, alternative care package, or declined outreach
  const studentStateMap = useMemo(() => {
    const map = {};
    const allKnown = [...inProgressAlerts, ...needsActionAlerts];
    for (const a of allKnown) {
      if (!a.pseudonym) continue;
      if (!map[a.pseudonym]) {
        map[a.pseudonym] = {
          outreachStatus: 'NONE',
          assignedBy: null,
          assignedByName: null,
          chatSessionId: null,
          declineCount: 0,
          lastDeclineReason: null,
          count: 0
        };
      }
      const entry = map[a.pseudonym];
      entry.count += 1;
      if ((a.declineCount || 0) > entry.declineCount) {
        entry.declineCount = a.declineCount || 0;
      }
      if (a.lastDeclineReason && !entry.lastDeclineReason) {
        entry.lastDeclineReason = a.lastDeclineReason;
      }
      const eff = getEffectiveOutreachStatus(a);
      const isAck = !!a.acknowledgedBy || a.status === 'ACKNOWLEDGED';
      const resolvedSessionId = a.chatSessionId || (a.referenceType === 'CHAT' ? a.referenceId : null);
      if (eff === 'ACTIVE' && isAck) {
        entry.outreachStatus = 'ACTIVE';
        entry.chatSessionId = resolvedSessionId || entry.chatSessionId;
      } else if (eff === 'WAITING') {
        entry.outreachStatus = 'WAITING';
        entry.chatSessionId = resolvedSessionId || entry.chatSessionId;
      } else if (eff === 'CONCLUDED' && entry.outreachStatus !== 'ACTIVE' && entry.outreachStatus !== 'WAITING') {
        entry.outreachStatus = 'CONCLUDED';
        entry.chatSessionId = resolvedSessionId || entry.chatSessionId;
      } else if (eff === 'DECLINED' && entry.outreachStatus !== 'ACTIVE' && entry.outreachStatus !== 'CONCLUDED' && entry.outreachStatus !== 'WAITING') {
        // DECLINED overrides INVITED to accurately reflect student's decision
      } else if (
        eff === 'ALT_CARE_SENT' &&
        entry.outreachStatus !== 'ACTIVE' &&
        entry.outreachStatus !== 'CONCLUDED' &&
        entry.outreachStatus !== 'WAITING'
      ) {
        entry.outreachStatus = 'ALT_CARE_SENT';
        entry.chatSessionId = resolvedSessionId || entry.chatSessionId;
      } else if (
        eff === 'DECLINED' &&
        entry.outreachStatus !== 'ACTIVE' &&
        entry.outreachStatus !== 'CONCLUDED' &&
        entry.outreachStatus !== 'WAITING' &&
        entry.outreachStatus !== 'ALT_CARE_SENT'
      ) {
        entry.outreachStatus = 'DECLINED';
        entry.chatSessionId = resolvedSessionId || entry.chatSessionId;
      } else if (eff === 'INVITED' && entry.outreachStatus !== 'ACTIVE' && entry.outreachStatus !== 'CONCLUDED' && entry.outreachStatus !== 'DECLINED' && entry.outreachStatus !== 'WAITING') {
      } else if (
        eff === 'INVITED' &&
        entry.outreachStatus !== 'ACTIVE' &&
        entry.outreachStatus !== 'CONCLUDED' &&
        entry.outreachStatus !== 'DECLINED' &&
        entry.outreachStatus !== 'ALT_CARE_SENT' &&
        entry.outreachStatus !== 'WAITING'
      ) {
        entry.outreachStatus = 'INVITED';
        entry.chatSessionId = resolvedSessionId || entry.chatSessionId;
      }
      if (a.acknowledgedBy && !entry.assignedBy) {
        entry.assignedBy = a.acknowledgedBy;
        entry.assignedByName = a.acknowledgedByName;
      }
    }
    return map;
  }, [needsActionAlerts, inProgressAlerts, getEffectiveOutreachStatus]);

  // Unified case-level outreach status helper (ensures cross-alert consistency)
  const getCaseOutreachStatus = useCallback(
    (a) => {
      let st = getEffectiveOutreachStatus(a);

      const isChatSource = a.alertType === 'CRISIS_CHAT' || a.referenceType === 'CHAT';
      if (st === 'WAITING' || (isChatSource && (st === 'NONE' || !st))) {
        return 'WAITING';
      }

      // Clinical Triage Guard: An alert sitting unassigned in Needs Action cannot be in active counseling
      const isUnassigned = (a.status === 'ACTIVE' || !a.acknowledgedBy) && !a.resolvedBy;
      if (isUnassigned && st === 'ACTIVE') {
        return 'NONE';
      }

      if ((st === 'NONE' || st === 'INVITED') && a.pseudonym && studentStateMap[a.pseudonym]) {
        const sState = studentStateMap[a.pseudonym];
        if (sState.outreachStatus === 'WAITING') {
          return 'WAITING';
        }
        if (sState.outreachStatus === 'CONCLUDED') {
          return 'CONCLUDED';
        }
        if (sState.outreachStatus === 'ALT_CARE_SENT') {
          return 'ALT_CARE_SENT';
        }
        if (sState.outreachStatus === 'DECLINED') {
          return sState.outreachStatus;
        }
        if (sState.outreachStatus === 'ACTIVE' && !isUnassigned) {
          return sState.outreachStatus;
        }
      }
      return st;
    },
    [getEffectiveOutreachStatus, studentStateMap]
  );

  // Group alerts by student pseudonym into single consolidated case cards
  const groupAlertsByStudent = useCallback((alertsList) => {
    if (!Array.isArray(alertsList)) return [];
    const groups = [];
    const map = new Map();

    for (const a of alertsList) {
      const key = a.pseudonym || `anon-${a.alertId}`;
      if (!map.has(key)) {
        const groupObj = {
          key,
          pseudonym: a.pseudonym,
          primaryAlert: a,
          childAlerts: [],
          allAlerts: [a]
        };
        map.set(key, groupObj);
        groups.push(groupObj);
      } else {
        const groupObj = map.get(key);
        const aId = a.alertId || a.id;
        if (!groupObj.allAlerts.some((existing) => (existing.alertId || existing.id) === aId)) {
          groupObj.childAlerts.push(a);
          groupObj.allAlerts.push(a);
        }
      }
    }
    return groups;
  }, []);

  // Staff directory for assigned names
  const [colleagueDirectory, setColleagueDirectory] = useState({
    psychologist: 'Dr. Clara Reyes, RPsy',
    psychometrician: 'Lead Psychometrician, RPM',
    maintenance: 'System Maintenance Engineer'
  });

  // Modal states
  const [pendingAction, setPendingAction] = useState(null); // { alertId, pseudonym, action: 'resolve' | 'escalate' }
  const [resolutionNotes, setResolutionNotes] = useState('');
  const [conflictModal, setConflictModal] = useState({ open: false, title: '', message: '' });
  const [reOutreachModal, setReOutreachModal] = useState({ open: false, alertId: null, pseudonym: '', message: '' });
  const [reOutreachModal, setReOutreachModal] = useState({
    open: false,
    alertId: null,
    pseudonym: '',
    message: '',
    declineCount: 1,
    declineReason: '',
    severity: 'MODERATE'
  });
  const [altCareModal, setAltCareModal] = useState({
    open: false,
    alertId: null,
    pseudonym: '',
    severity: 'MODERATE',
    declineCount: 1,
    declineReason: '',
    mode: 'CARE_PACKAGE',
    exerciseCode: 'grounding-54321',
    careNote: '',
    walkInInfo: 'Guidance and Counseling Office walk-in hours (Monday to Friday, 8:00 AM to 5:00 PM) whenever you prefer offline support.',
    targetUsername: '',
    handoffNote: '',
    sendGentleInvite: false,
    watchNotes: '',
    submitting: false
  });
  const [initiatingAlertId, setInitiatingAlertId] = useState(null);
  const [deleteModal, setDeleteModal] = useState({ open: false, alertId: null, pseudonym: '', count: 1 });
  const [historyActionLoadingId, setHistoryActionLoadingId] = useState(null);

  // Incident Case Threading: track expanded child posts accordion
  const [expandedThreads, setExpandedThreads] = useState({});
  const toggleExpandThread = (key) => {
    setExpandedThreads((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  // Toast
  const [toastMsg, setToastMsg] = useState('');

  const isMountedRef = useRef(true);

  const showToast = (msg) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? '' : prev));
    }, 3000);
  };

  // Load colleague directory
  // Load colleague directory & Calm-Down Kit catalog for Alternative Care dispatch
  useEffect(() => {
    colleaguesApi
      .getColleagues()
      .then((list) => {
        if (Array.isArray(list)) {
          const map = {};
          const clinicalStaff = [];
          list.forEach((c) => {
            if (c.username && c.fullName) {
              map[c.username] = c.fullName;
            }
            if (
              c.username &&
              c.active !== false &&
              (c.role === 'PROFESSIONAL' || c.role === 'SUPER_ADMIN')
            ) {
              clinicalStaff.push(c);
            }
          });
          setColleagueDirectory((prev) => ({ ...prev, ...map }));
          setColleagueList(clinicalStaff);
        }
      })
      .catch(() => { });

    calmDownApi
      .getActiveExercises()
      .then((exList) => {
        if (Array.isArray(exList) && exList.length > 0) {
          setCalmExercises(exList);
        }
      })
      .catch(() => { });
  }, []);

  const formatStaffName = useCallback(
    (uName, fName) => {
      if (fName && fName.trim() && fName !== uName) return fName;
      if (colleagueDirectory[uName]) return colleagueDirectory[uName];
      return uName ? uName.charAt(0).toUpperCase() + uName.slice(1) : 'Assigned Clinician';
    },
    [colleagueDirectory]
  );

  const formatResolutionNotes = useCallback((notes) => {
    if (!notes || typeof notes !== 'string') return null;
    const parts = notes
      .split(/\r?\n/)
      .flatMap((line) => line.split(/(?<=[.!?])\s+/))
      .map((s) => s.trim())
      .filter(Boolean);

    const seen = new Set();
    const unique = [];
    for (const p of parts) {
      const lower = p.toLowerCase();
      if (!seen.has(lower)) {
        seen.add(lower);
        unique.push(p);
      }
    }

    const hasClosed = unique.some(
      (l) => l.toLowerCase().includes('session closed') || l.toLowerCase().includes('concluded')
    );

    const filtered = hasClosed
      ? unique.filter(
        (l) =>
          !l.toLowerCase().includes('in active counseling') &&
          !l.toLowerCase().includes('accepted outreach check-in')
      )
      : unique;

    const finalParts = filtered.length > 0 ? filtered : unique;
    return finalParts.join(' ');
  }, []);

  // Load Stats
  const loadStats = useCallback(
    async (silent = false) => {
      try {
        const s = await alertsApi.getStats(silent);
        if (!isMountedRef.current) return;
        const needsActionNum = s.activeCases !== undefined ? s.activeCases : (s.active || 0);
        const inProgressNum = s.inProgressCases !== undefined ? s.inProgressCases : (s.inProgress !== undefined ? s.inProgress : s.acknowledged || 0);
        const resolvedNum = s.resolvedCases !== undefined ? s.resolvedCases : (s.resolved || 0);
        setStats({
          active: needsActionNum,
          inProgress: inProgressNum,
          resolved: resolvedNum,
          todayCritical: s.todayCritical || 0
        });
      } catch (e) {
        console.warn('Stats error:', e);
      }
    },
    []
  );

  // Load Needs Action
  const loadNeedsAction = useCallback(async (silent = false) => {
    try {
      const data = await alertsApi.getNeedsAction(silent);
      if (!isMountedRef.current) return;
      if (Array.isArray(data)) {
        const sevWeight = { CRITICAL: 4, HIGH: 3, MODERATE: 2, LOW: 1, INFO: 0 };
        data.sort((a, b) => {
          const wA = sevWeight[a.severity?.toUpperCase()] || 0;
          const wB = sevWeight[b.severity?.toUpperCase()] || 0;
          if (wA !== wB) return wB - wA;
          const tA = parseDateString(a.createdAt)?.getTime() || 0;
          const tB = parseDateString(b.createdAt)?.getTime() || 0;
          return tB - tA;
        });
        setNeedsActionAlerts(data);
      } else {
        setNeedsActionAlerts([]);
      }
    } catch (e) {
      console.warn('Needs Action error:', e);
    }
  }, []);

  // Load In Progress & Live Sessions
  const loadInProgress = useCallback(async (silent = false) => {
    try {
      const [data, sessData] = await Promise.all([
        alertsApi.getInProgress(silent),
        username
          ? chatApi.getProfessionalSessions(username).catch(() => null)
          : Promise.resolve(null)
      ]);
      if (!isMountedRef.current) return;

      if (sessData) {
        const map = {};
        const all = [
          ...(sessData.active || []),
          ...(sessData.waiting || []),
          ...(sessData.invited || []),
          ...(sessData.declined || []),
          ...(sessData.closed || [])
        ];
        all.forEach((s) => {
          if (s.sessionId) map[s.sessionId] = s;
          if (s.studentPseudonym) {
            const existing = map[s.studentPseudonym];
            if (!existing || existing.status === 'INVITED' || s.status === 'ACTIVE' || s.status === 'CLOSED') {
              map[s.studentPseudonym] = s;
            }
          }
        });
        setSessionsMap(map);
      }

      if (Array.isArray(data)) {
        data.sort((a, b) => {
          const tA = parseDateString(a.createdAt)?.getTime() || 0;
          const tB = parseDateString(b.createdAt)?.getTime() || 0;
          return tB - tA;
        });
        setInProgressAlerts(data);
      } else {
        setInProgressAlerts([]);
      }
    } catch (e) {
      console.warn('In Progress error:', e);
    }
  }, [username]);

  // Load History
  const loadHistory = useCallback(async (silent = false) => {
    try {
      const data = await alertsApi.getHistory('ALL', silent);
      if (!isMountedRef.current) return;
      if (Array.isArray(data)) {
        data.sort((a, b) => {
          const tA = parseDateString(a.createdAt)?.getTime() || 0;
          const tB = parseDateString(b.createdAt)?.getTime() || 0;
          return tB - tA;
        });
        setHistoryAlerts(data);
      } else {
        setHistoryAlerts([]);
      }
    } catch (e) {
      console.warn('History error:', e);
    }
  }, []);

  // Unified data loader: atomically loads all queues, stats, and live chat states together
  const loadAllData = useCallback(
    async (silent = false) => {
      try {
        const [statsRes, needsActionRes, inProgressRes, sessRes, historyRes] = await Promise.all([
          alertsApi.getStats(silent).catch(() => null),
          alertsApi.getNeedsAction(silent).catch(() => []),
          alertsApi.getInProgress(silent).catch(() => []),
          username ? chatApi.getProfessionalSessions(username).catch(() => null) : Promise.resolve(null),
          alertsApi.getHistory('ALL', silent).catch(() => [])
        ]);

        if (!isMountedRef.current) return;

        // Process Stats
        if (statsRes) {
          const needsActionNum = statsRes.activeCases !== undefined ? statsRes.activeCases : (statsRes.active || 0);
          const inProgressNum = statsRes.inProgressCases !== undefined ? statsRes.inProgressCases : (statsRes.inProgress !== undefined ? statsRes.inProgress : statsRes.acknowledged || 0);
          const declinedNum = statsRes.declinedCases !== undefined ? statsRes.declinedCases : 0;
          const repeatedDeclinedNum = statsRes.repeatedDeclinedCases !== undefined ? statsRes.repeatedDeclinedCases : 0;
          const resolvedNum = statsRes.resolvedCases !== undefined ? statsRes.resolvedCases : (statsRes.resolved || 0);
          setStats({
            active: needsActionNum,
            inProgress: inProgressNum,
            declined: declinedNum,
            repeatedDeclined: repeatedDeclinedNum,
            resolved: resolvedNum,
            todayCritical: statsRes.todayCritical || 0
          });
        }

        // Process Sessions
        if (sessRes) {
          const map = {};
          const all = [
            ...(sessRes.active || []),
            ...(sessRes.waiting || []),
            ...(sessRes.invited || []),
            ...(sessRes.declined || []),
            ...(sessRes.closed || [])
          ];
          all.forEach((s) => {
            if (s.sessionId) map[s.sessionId] = s;
            if (s.studentPseudonym) {
              const existing = map[s.studentPseudonym];
              if (!existing || existing.status === 'INVITED' || s.status === 'ACTIVE' || s.status === 'CLOSED') {
                map[s.studentPseudonym] = s;
              }
            }
          });
          setSessionsMap(map);
        }

        // Process Needs Action
        if (Array.isArray(needsActionRes)) {
          const sevWeight = { CRITICAL: 4, HIGH: 3, MODERATE: 2, LOW: 1, INFO: 0 };
          const sorted = [...needsActionRes].sort((a, b) => {
            const wA = sevWeight[a.severity?.toUpperCase()] || 0;
            const wB = sevWeight[b.severity?.toUpperCase()] || 0;
            if (wA !== wB) return wB - wA;
            const tA = parseDateString(a.createdAt)?.getTime() || 0;
            const tB = parseDateString(b.createdAt)?.getTime() || 0;
            return tB - tA;
          });
          setNeedsActionAlerts(sorted);
        } else {
          setNeedsActionAlerts([]);
        }

        // Process In Progress
        if (Array.isArray(inProgressRes)) {
          const sorted = [...inProgressRes].sort((a, b) => {
            const tA = parseDateString(a.createdAt)?.getTime() || 0;
            const tB = parseDateString(b.createdAt)?.getTime() || 0;
            return tB - tA;
          });
          setInProgressAlerts(sorted);
        } else {
          setInProgressAlerts([]);
        }

        // Process History
        if (Array.isArray(historyRes)) {
          const sorted = [...historyRes].sort((a, b) => {
            const tA = parseDateString(a.createdAt)?.getTime() || 0;
            const tB = parseDateString(b.createdAt)?.getTime() || 0;
            return tB - tA;
          });
          setHistoryAlerts(sorted);
        } else {
          setHistoryAlerts([]);
        }

        // Clinician is viewing Crisis Alerts: keep nav badge at 0 and update seen timestamp
        updateBadge('crisis-alerts', 0);
        try {
          localStorage.setItem('safespace_last_seen_alerts', new Date().toISOString());
        } catch { }
      } catch (e) {
        console.warn('loadAllData error:', e);
      }
    },
    [username, currentHistoryFilter, updateBadge]
  );

  // Initial load and periodic 15s refresh for ALL data queues together
  useEffect(() => {
    isMountedRef.current = true;
    updateBadge('crisis-alerts', 0);
    try {
      localStorage.setItem('safespace_last_seen_alerts', new Date().toISOString());
    } catch { }
    loadAllData(false);

    // Auto-refresh every 8s for all queues
    const timer = setInterval(() => {
      loadAllData(true);
    }, 8000);

    return () => {
      isMountedRef.current = false;
      clearInterval(timer);
    };
  }, [loadAllData]);

  // Handle Tab Change
  const handleTabSwitch = (tab) => {
    setActiveTab(tab);
    if (tab === 'history') {
      const now = Date.now();
      setLastSeenHistoryAt(now);
      try {
        localStorage.setItem('safespace_last_seen_resolved_history', String(now));
      } catch { }
      loadHistory(true);
    }
  };

  useEffect(() => {
    if (activeTab === 'history') {
      const now = Date.now();
      setLastSeenHistoryAt(now);
      try {
        localStorage.setItem('safespace_last_seen_resolved_history', String(now));
      } catch { }
    }
  }, [activeTab]);

  // Actions
  const handleAcknowledge = async (alertId) => {
    try {
      await alertsApi.acknowledge(alertId);
      showToast('Alert acknowledged');
      loadAllData(true);
    } catch (e) {
      console.warn('Ack error:', e);
    }
  };

  const handleAcknowledgeCase = async (group) => {
    try {
      if (group.pseudonym) {
        await alertsApi.acknowledgeCase(group.pseudonym);
        showToast(`Case acknowledged for ${group.pseudonym}`);
      } else if (group.primaryAlert?.alertId) {
        await alertsApi.acknowledge(group.primaryAlert.alertId);
        showToast('Alert acknowledged');
      }
      loadAllData(true);
    } catch (e) {
      console.warn('Ack case error:', e);
    }
  };

  const handleQuickResolveDeclined = async (alertId, pseudonym = null) => {
    try {
      if (pseudonym) {
        const notes = 'Student exercised autonomy to vent only (outreach declined). Verified safe to monitor, no acute escalation required.';
        await alertsApi.resolveCase(pseudonym, notes);
        showToast(`Case for ${pseudonym} marked as resolved (Monitored)`);
      } else {
        await alertsApi.quickResolveDeclined(alertId);
        showToast('Marked as resolved (Monitored)');
      }
      loadAllData(true);
    } catch (e) {
      console.warn('Quick resolve error:', e);
      showToast('Error resolving alert.');
    }
  };

  const openResolveModal = (alertId, action, pseudonym = null) => {
    const openResolveModal = (alertId, action, pseudonym = null, presetNotes = '') => {
      setPendingAction({ alertId, action, pseudonym });
      setResolutionNotes('');
      setResolutionNotes(presetNotes || '');
    };
    const openResolveModal = (alertId, action, pseudonym = null, presetNotes = '') => {
      setPendingAction({ alertId, action, pseudonym });
      setResolutionNotes(presetNotes || '');
    };

    const openAltCareModal = (alertObj, effectiveSeverity, caseDeclineCount, caseDeclineReason) => {
      const defaultExCode =
        effectiveSeverity === 'CRITICAL' || effectiveSeverity === 'HIGH'
          ? 'grounding-54321'
          : 'box-breathing-444';
      const availableColleagues = colleagueList.filter((c) => c.username !== username);
      const defaultTarget = availableColleagues.length > 0 ? availableColleagues[0].username : (colleagueList[0]?.username || '');

      setAltCareModal({
        open: true,
        alertId: alertObj.alertId,
        pseudonym: alertObj.pseudonym || 'Anonymous Student',
        severity: effectiveSeverity,
        declineCount: caseDeclineCount || 1,
        declineReason: caseDeclineReason || 'Prefers to vent only',
        mode: 'CARE_PACKAGE',
        exerciseCode: alertObj.recommendedExerciseCode || defaultExCode,
        careNote:
          'Thank you for sharing on Safe Space. Your preference is respected and there is no pressure to join a live chat. Whenever helpful, you can try this self-guided exercise at your own pace.',
        walkInInfo:
          'Guidance and Counseling Office walk-in hours (Monday to Friday, 8:00 AM to 5:00 PM) remain open whenever you prefer offline support.',
        targetUsername: defaultTarget,
        handoffNote:
          caseDeclineCount >= 2
            ? `Student declined ${caseDeclineCount} outreach invites (${caseDeclineReason || 'prefers self-paced space'}). Transferring for gentle colleague oversight.`
            : `Reassigning case (${caseDeclineReason || 'prefers self-paced space'}).`,
        sendGentleInvite: false,
        watchNotes:
          `Student declined ${caseDeclineCount || 1} consultation invite(s) (${caseDeclineReason || 'prefers to vent only'}). Maintaining passive observational watch on future Rant Board activity.`,
        submitting: false
      });
    };

    const closeAltCareModal = () => {
      setAltCareModal((prev) => ({ ...prev, open: false, submitting: false }));
    };

    const handleSubmitAlternativeCare = async () => {
      if (!altCareModal.alertId || altCareModal.submitting) return;
      setAltCareModal((prev) => ({ ...prev, submitting: true }));
      try {
        const selectedEx = calmExercises.find((ex) => ex.exerciseCode === altCareModal.exerciseCode);
        let payload;
        if (altCareModal.mode === 'CARE_PACKAGE') {
          payload = {
            actionType: 'CARE_PACKAGE',
            professionalName: fullName || username || 'Counseling Staff',
            careNote: altCareModal.careNote,
            exerciseCode: altCareModal.exerciseCode,
            exerciseTitle: selectedEx ? selectedEx.title : '5-4-3-2-1 Sensory Grounding',
            walkInInfo: altCareModal.walkInInfo
          };
        } else if (altCareModal.mode === 'REASSIGN_COUNSELOR') {
          if (!altCareModal.targetUsername) {
            showToast('Select a Counseling Staff colleague to reassign this case.');
            setAltCareModal((prev) => ({ ...prev, submitting: false }));
            return;
          }
          payload = {
            actionType: 'REASSIGN_COUNSELOR',
            targetUsername: altCareModal.targetUsername,
            handoffNote: altCareModal.handoffNote,
            sendGentleInvite: Boolean(altCareModal.sendGentleInvite)
          };
        } else {
          payload = {
            actionType: 'PASSIVE_MONITORING',
            notes: altCareModal.watchNotes
          };
        }

        const res = await alertsApi.applyAlternativeCare(altCareModal.alertId, payload);
        closeAltCareModal();
        showToast(res.message || 'Alternative care pathway applied.');
        setActiveTab('declined');
        await loadAllData(true);
      } catch (err) {
        setAltCareModal((prev) => ({ ...prev, submitting: false }));
        showToast(err.message || 'Failed to apply alternative care.');
      }
    };

    const closeResolveModal = () => {
      setPendingAction(null);
      setResolutionNotes('');
    };

    const handleConfirmAction = async () => {
      if (!pendingAction) return;
      try {
        if (pendingAction.action === 'resolve') {
          if (pendingAction.pseudonym) {
            await alertsApi.resolveCase(pendingAction.pseudonym, resolutionNotes);
            showToast(`Case resolved for ${pendingAction.pseudonym}`);
          } else {
            await alertsApi.resolve(pendingAction.alertId, resolutionNotes);
            showToast('Alert resolved');
          }
        } else {
          await alertsApi.escalate(pendingAction.alertId, resolutionNotes);
          showToast('Alert escalated');
        }
        closeResolveModal();
        loadAllData(true);
      } catch (e) {
        showToast('Action failed. Try again.');
      }
    };

    const handleArchiveCase = async (alertId, pseudonym) => {
      if (!alertId) return;
      try {
        setHistoryActionLoadingId(`archive-${alertId}`);
        await alertsApi.archiveAlert(alertId);
        showToast(pseudonym ? `Archived case for ${pseudonym}` : 'Case archived');
        await Promise.all([loadHistory(true), loadStats(true)]);
      } catch (err) {
        console.error('Failed to archive case:', err);
        showToast(err.message || 'Failed to archive case');
      } finally {
        setHistoryActionLoadingId(null);
      }
    };

    const handleRestoreCase = async (alertId, pseudonym) => {
      if (!alertId) return;
      try {
        setHistoryActionLoadingId(`restore-${alertId}`);
        await alertsApi.unarchiveAlert(alertId);
        showToast(pseudonym ? `Restored case for ${pseudonym} to active history` : 'Case restored to active history');
        await Promise.all([loadHistory(true), loadStats(true)]);
      } catch (err) {
        console.error('Failed to restore case:', err);
        showToast(err.message || 'Failed to restore case');
      } finally {
        setHistoryActionLoadingId(null);
      }
    };

    const openDeleteModal = (alertId, pseudonym, count = 1) => {
      setDeleteModal({
        open: true,
        alertId,
        pseudonym: pseudonym || 'Anonymous Student',
        count: count || 1
      });
    };

    const closeDeleteModal = () => {
      setDeleteModal({ open: false, alertId: null, pseudonym: '', count: 1 });
    };

    const handleConfirmDelete = async () => {
      if (!deleteModal.alertId) return;
      try {
        setHistoryActionLoadingId(`delete-${deleteModal.alertId}`);
        await alertsApi.deleteAlert(deleteModal.alertId);
        const studentName = deleteModal.pseudonym;
        closeDeleteModal();
        showToast(`Permanently deleted case for ${studentName}`);
        await Promise.all([loadHistory(true), loadStats(true)]);
      } catch (err) {
        console.error('Failed to delete case:', err);
        showToast(err.message || 'Failed to delete case');
      } finally {
        setHistoryActionLoadingId(null);
      }
    };

    const handleInitiateChat = async (alertId, force = false) => {
      if (!alertId) {
        showToast('Cannot reach out: alert identifier missing.');
        return;
      }
      if (initiatingAlertId) return;
      setInitiatingAlertId(alertId);
      try {
        const proName = fullName || username || 'Counselor';
        const data = await alertsApi.initiateChat(alertId, proName, force);

        if (data.status === 'recently_declined') {
          setReOutreachModal({
            open: true,
            alertId: alertId,
            pseudonym: data.pseudonym,
            message: data.message
          message: data.message,
            message: data.message,
            declineCount: data.declineCount || 1,
            declineReason: data.declineReason || 'Prefers to vent only',
            severity: data.severity || 'MODERATE'
          });
          return;
        }

        if (data.status === 'already_active_with_other') {
          setConflictModal({
            open: true,
            title: 'Active Counseling in Progress',
            message: `This student is currently in an active 1-on-1 counseling session with <strong>${data.professionalName}</strong>.<br><br>To protect student privacy and avoid conflicting guidance, only one professional can conduct a session at a time.`
          });
          return;
        }

        if (data.status === 'already_invited_by_other') {
          setConflictModal({
            open: true,
            title: 'Outreach Invitation Pending',
            message: `An outreach invitation has already been sent to this student by <strong>${data.professionalName}</strong>.<br><br>We are currently awaiting the student's response.`
          });
          return;
        }

        if (data.status === 'invite_already_pending') {
          showToast('Outreach invitation is already pending with this student');
          setActiveTab('inProgress');
          loadAllData(true);
          return;
        }

        if (data.status === 'invite_sent') {
          showToast('Outreach invitation sent to student (Waiting for student to accept)');
          setActiveTab('inProgress');
          loadAllData(true);
          return;
        }

        if (data.status === 'claimed_waiting') {
          showToast("Connected to student's waiting chat session. Redirecting...");
          setTimeout(() => {
            navigate(`/anon-chat?session=${data.sessionId}`);
          }, 700);
          return;
        }

        if (data.status === 'resumed_active') {
          showToast('Resuming active counseling session. Redirecting...');
          setTimeout(() => {
            navigate(`/anon-chat?session=${data.sessionId}`);
          }, 700);
          return;
        }

        // Fallback
        showToast('Connecting to chat session...');
        setTimeout(() => {
          navigate(`/anon-chat?session=${data.sessionId}`);
        }, 700);
      } catch (e) {
        console.warn('Chat initiation error:', e);
        showToast(e.message || 'Failed to reach out. Try again.');
      } finally {
        setInitiatingAlertId(null);
      }
    };

    const handleConfirmReOutreach = async () => {
      if (!reOutreachModal.alertId) return;
      const targetAlertId = reOutreachModal.alertId;
      setReOutreachModal({ open: false, alertId: null, pseudonym: '', message: '' });
      setReOutreachModal({
        open: false,
        alertId: null,
        pseudonym: '',
        message: '',
        declineCount: 1,
        declineReason: '',
        severity: 'MODERATE'
      });
      await handleInitiateChat(targetAlertId, true);
    };
    const handleConfirmReOutreach = async () => {
      if (!reOutreachModal.alertId) return;
      const targetAlertId = reOutreachModal.alertId;
      setReOutreachModal({
        open: false,
        alertId: null,
        pseudonym: '',
        message: '',
        declineCount: 1,
        declineReason: '',
        severity: 'MODERATE'
      });
      await handleInitiateChat(targetAlertId, true);
    };

    // Status tag rendering
    const renderOutreachStatusTag = (a) => {
      const renderOutreachStatusTag = (a, caseDeclineCount = 0) => {
        if (a.status === 'RESOLVED') {
          return (
            <span className="alert-tag status-resolved">
              RESOLVED
            </span>
          );
        }
        if (a.status === 'ESCALATED') {
          return (
            <span className="alert-tag status-escalated">
              ESCALATED
            </span>
          );
        }
        const outreachStatus = getCaseOutreachStatus(a);
        const isChatSource = a.alertType === 'CRISIS_CHAT' || a.referenceType === 'CHAT';
        const dCount = Math.max(caseDeclineCount || 0, a.declineCount || 0, outreachStatus === 'DECLINED' || outreachStatus === 'ALT_CARE_SENT' ? 1 : 0);
        // Status tag rendering
        const renderOutreachStatusTag = (a, caseDeclineCount = 0) => {
          if (a.status === 'RESOLVED') {
            return (
              <span className="alert-tag status-resolved">
                RESOLVED
              </span>
            );
          }
          if (a.status === 'ESCALATED') {
            return (
              <span className="alert-tag status-escalated">
                ESCALATED
              </span>
            );
          }
          const outreachStatus = getCaseOutreachStatus(a);
          const isChatSource = a.alertType === 'CRISIS_CHAT' || a.referenceType === 'CHAT';
          const dCount = Math.max(caseDeclineCount || 0, a.declineCount || 0, outreachStatus === 'DECLINED' || outreachStatus === 'ALT_CARE_SENT' ? 1 : 0);

          if (outreachStatus === 'ALT_CARE_SENT') {
            return (
              <span className="alert-tag status-alt-care">
                Alt. Care Dispatched{dCount >= 2 ? ` (${dCount}x Declined)` : ''}
              </span>
            );
          }
          if (outreachStatus === 'DECLINED') {
            return (
              <span className="alert-tag status-declined">
                Outreach Declined (Venting Only)
                <span className={`alert-tag ${dCount >= 2 ? 'status-repeated-declined' : 'status-declined'}`}>
                  {dCount >= 2 ? `Repeatedly Declined (${dCount}x)` : 'Outreach Declined (1x)'}
                </span>
                );
                if (outreachStatus === 'ALT_CARE_SENT') {
      return (
                <span className="alert-tag status-alt-care">
                  Alt. Care Dispatched{dCount >= 2 ? ` (${dCount}x Declined)` : ''}
                </span>
                );
    }
                if (outreachStatus === 'DECLINED') {
      return (
                <span className={`alert-tag ${dCount >= 2 ? 'status-repeated-declined' : 'status-declined'}`}>
                  {dCount >= 2 ? `Repeatedly Declined (${dCount}x)` : 'Outreach Declined (1x)'}
                </span>
                );
    }
                if (outreachStatus === 'WAITING' || (isChatSource && activeTab === 'needsAction' && a.status === 'ACTIVE')) {
      return (
                <span className="alert-tag status-chat-waiting" title="Student is currently in the Anonymous Chat queue waiting for a counselor">
                  Waiting in Chat Queue
                </span>
                );
    }
                if (outreachStatus === 'INVITED') {
      return (
                <span className="alert-tag status-invited">
                  Outreach Sent (Awaiting Student)
                </span>
                );
    }
                if (outreachStatus === 'ACTIVE' && activeTab === 'inProgress') {
      return (
                <span className="alert-tag status-chat-active">
                  In Active Counseling
                </span>
                );
    }
                if (outreachStatus === 'CONCLUDED' && activeTab !== 'needsAction') {
      return (
                <span className="alert-tag status-concluded">
                  Session Concluded
                </span>
                );
    }
                if (a.status === 'ACTIVE') {
      return null;
    }
                return (
                <span className={`alert-tag status-${a.status?.toLowerCase()}`}>{a.status}</span>
                );
  };

  // Render Alert Card (supports either a group of alerts for a student, or a single alert)
  const renderAlertCard = (item, showActions, isHistory = false) => {
    const isGroup = !!item.primaryAlert;
                const a = isGroup ? item.primaryAlert : item;
                const childAlerts = isGroup ? item.childAlerts : [];
                const allAlerts = isGroup ? item.allAlerts : [a];
                const groupKey = isGroup ? item.key : (a.alertId || a.id);
                const targetAlertId = a.alertId || (allAlerts[0] && allAlerts[0].alertId);
                const isExpanded = !!expandedThreads[groupKey];
                const totalCount = allAlerts.length;

    const isCritical = allAlerts.some((al) => al.severity === 'CRITICAL');
    const isHigh = !isCritical && allAlerts.some((al) => al.severity === 'HIGH');
                const effectiveSeverity = isCritical ? 'CRITICAL' : isHigh ? 'HIGH' : (a.severity || 'MODERATE');

                // Cross-tab student state lookup
                const studentState = a.pseudonym ? studentStateMap[a.pseudonym] : null;
                const outreachStatus = getCaseOutreachStatus(a);
                const isDeclinedCase = outreachStatus === 'DECLINED' || outreachStatus === 'ALT_CARE_SENT';
                const caseDeclineCount = Math.max(
      ...allAlerts.map((al) => al.declineCount || 0),
                studentState ? studentState.declineCount || 0 : 0,
                isDeclinedCase ? 1 : 0
                );
    const isRepeatedDecline = caseDeclineCount >= 2;
                const caseDeclineReason =
      allAlerts.map((al) => al.lastDeclineReason).find(Boolean) ||
                (studentState ? studentState.lastDeclineReason : null) ||
                'Prefers to vent only';
    const altActionAlert = allAlerts.find((al) => al.alternativeAction) || a;
                const altAction = altActionAlert?.alternativeAction || null;
                const altExerciseTitle = altActionAlert?.recommendedExerciseTitle || null;
                const altByName = altActionAlert?.alternativeActionByName || altActionAlert?.alternativeActionBy || null;
                const altCareNote = altActionAlert?.alternativeCareNote || null;

                const targetChatSessionId = a.chatSessionId || (a.referenceType === 'CHAT' ? a.referenceId : null) || (studentState ? studentState.chatSessionId : null);
                const isChatSource = a.alertType === 'CRISIS_CHAT' || a.referenceType === 'CHAT';
                const isChatWaiting = isChatSource && (outreachStatus === 'WAITING' || outreachStatus === 'NONE');

    // Latest alert in the thread/group (for accurate recent activity timestamp)
    const latestAlert = allAlerts.reduce((latest, curr) => {
      const tCurr = parseDateString(curr.createdAt)?.getTime() || 0;
                const tLatest = parseDateString(latest?.createdAt)?.getTime() || 0;
      return tCurr > tLatest ? curr : latest;
    }, allAlerts[0] || a);

    // Robust banner assignment detection across all alerts in case
    const ackAlert = allAlerts.find((al) => al.acknowledgedBy);
    const resolvedAlert = allAlerts.find((al) => al.resolvedBy);

                const resolvedUser = a.resolvedBy || (resolvedAlert ? resolvedAlert.resolvedBy : null);
                const resolvedName = a.resolvedByName || (resolvedAlert ? resolvedAlert.resolvedByName : null);
                const resolvedAt = a.resolvedAt || (resolvedAlert ? resolvedAlert.resolvedAt : null);

                const ackUser = a.acknowledgedBy || (ackAlert ? ackAlert.acknowledgedBy : null) || (studentState ? studentState.assignedBy : null);
                const ackName = a.acknowledgedByName || (ackAlert ? ackAlert.acknowledgedByName : null) || (studentState ? studentState.assignedByName : null);
                const ackAt = a.acknowledgedAt || (ackAlert ? ackAlert.acknowledgedAt : null);

    // Dynamic freshness for unacknowledged rants
    const activeAlerts = allAlerts.filter((al) => al.status === 'ACTIVE');
    const newestActiveAlert = activeAlerts.reduce((latest, curr) => {
      const tCurr = parseDateString(curr.createdAt)?.getTime() || 0;
                const tLatest = parseDateString(latest?.createdAt)?.getTime() || 0;
      return tCurr > tLatest ? curr : latest;
    }, null);

                const isNewerThanAck = !!(
                ackAt &&
                latestAlert &&
      parseDateString(latestAlert.createdAt)?.getTime() > parseDateString(ackAt)?.getTime() + 5000
                );

    const hasNewActivity = activeAlerts.length > 0 || isNewerThanAck;
    const canAck = showActions && (activeAlerts.length > 0 || isNewerThanAck);
    const canResolve = showActions && allAlerts.some((al) => al.status === 'ACTIVE' || al.status === 'ACKNOWLEDGED');

                const newestUnreviewedAlert = newestActiveAlert || (isNewerThanAck ? latestAlert : null);
                const unreviewedAgeMs = newestUnreviewedAlert
                ? Date.now() - (parseDateString(newestUnreviewedAlert.createdAt)?.getTime() || 0)
                : Infinity;
    const isFreshActive = unreviewedAgeMs >= 0 && unreviewedAgeMs < 20 * 60 * 1000; // 20 min freshness threshold

                let bannerClass = 'unassigned';
                let assignmentText = (
                <span>
                  <strong>Unassigned</strong>: Awaiting clinician response
                </span>
                );
                let timestampText = '';

                if (resolvedUser) {
                  bannerClass = 'resolved';
                const staffName = formatStaffName(resolvedUser, resolvedName);
                assignmentText = (
                <span>
                  Resolved by: <strong>{staffName}</strong>
                </span>
                );
                if (resolvedAt) {
                  timestampText = timeAgo(resolvedAt);
      }
    } else if (ackUser) {
                  bannerClass = 'acknowledged';
                const staffName = formatStaffName(ackUser, ackName);
                assignmentText = (
                <span>
                  Monitored by: <strong>{staffName}</strong>
                </span>
                );
                if (ackAt) {
                  timestampText = timeAgo(ackAt);
      }
    }

                return (
                <div key={groupKey} className={`alert-card sev-${effectiveSeverity} ${a.archived ? 'is-archived' : ''}`}>
                  <div className={`alert-sev-icon ${effectiveSeverity}`}>
                    <i className={`fas ${SEV_ICONS[effectiveSeverity] || 'fa-bell'}`}></i>
                  </div>
                  <div className="alert-body">
                    <div className="alert-top">
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.45rem',
                          minWidth: 0,
                          flexWrap: 'wrap'
                        }}
                      >
                        <div className="alert-title">{a.title}</div>
                        {totalCount > 1 && (
                          <span
                            className="alert-thread-badge"
                            title={`${totalCount} recent posts from this student grouped into one incident case`}
                          >
                            ({totalCount} expressions logged)
                          </span>
                        )}
                        {isCritical ? (
                          <span className="alert-critical-badge">
                            <i className="fas fa-circle-exclamation"></i> CRITICAL: IMMEDIATE ACTION
                          </span>
                        ) : isHigh ? (
                          <span className="alert-high-badge" title="High emotional distress / acute expression requiring clinician check-in">
                            <i className="fas fa-triangle-exclamation"></i> HIGH PRIORITY
                          </span>
                        ) : null}
                        {canAck && !resolvedUser && ackUser && (
                          isFreshActive ? (
                            <span
                              className="alert-tag alert-tag-new-activity"
                              title={`Student submitted additional rant (${timeAgo(newestUnreviewedAlert?.createdAt)}) while this case is in progress`}
                            >
                              New rant submitted ({timeAgo(newestUnreviewedAlert?.createdAt)})
                            </span>
                          ) : (
                            <span
                              className="alert-tag alert-tag-unreviewed"
                              title={`Unreviewed rant submitted ${timeAgo(newestUnreviewedAlert?.createdAt)}`}
                            >
                              Unreviewed rant ({timeAgo(newestUnreviewedAlert?.createdAt)})
                            </span>
                          )
                        )}
                      </div>
                      <div className="alert-time" title={latestAlert?.createdAt ? `Latest rant: ${latestAlert.createdAt}` : ''}>
                        {timeAgo(latestAlert?.createdAt || a.createdAt)}
                      </div>
                    </div>

                    {/* Student Post / Message Excerpt */}
                    {a.message && (
                      <div className="alert-msg-box">
                        <div className="alert-msg">"{a.message}"</div>
                      </div>
                    )}

                    {/* Incident Case Threading: Accordion for older rants */}
                    {childAlerts && childAlerts.length > 0 && (
                      <div className="alert-thread-box">
                        <button
                          type="button"
                          className="alert-thread-toggle"
                          onClick={() => toggleExpandThread(groupKey)}
                        >
                          <span style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                            <i className={`fas fa-chevron-${isExpanded ? 'up' : 'down'}`}></i>
                            {isExpanded
                              ? 'Hide earlier rants from this student'
                              : `View ${childAlerts.length} earlier ${childAlerts.length === 1 ? 'rant' : 'rants'} in this window`}
                          </span>
                          <span className="thread-pill">{childAlerts.length} older</span>
                        </button>
                        {isExpanded && (
                          <div className="alert-thread-history">
                            {childAlerts
                              .slice()
                              .sort((x, y) => {
                                const tX = parseDateString(x.createdAt)?.getTime() || 0;
                                const tY = parseDateString(y.createdAt)?.getTime() || 0;
                                return tY - tX;
                              })
                              .map((child) => (
                                <div key={child.alertId || child.id} className="thread-history-card">
                                  <div className="thread-history-header">
                                    <span className="thread-history-time">
                                      {timeAgo(child.createdAt)}
                                    </span>
                                    <div className="thread-history-tags">
                                      {(child.status === 'ACTIVE' || (ackAt && parseDateString(child.createdAt)?.getTime() > parseDateString(ackAt)?.getTime() + 5000)) && (
                                        <span className="thread-tag new-activity">
                                          <i className="fas fa-circle" style={{ fontSize: '0.4rem' }}></i> New
                                        </span>
                                      )}
                                      {child.energyScore && (
                                        <span className={`thread-tag energy ${child.energyScore >= 8 ? 'intensity-high' : ''}`}>Intensity {child.energyScore}/10</span>
                                      )}
                                      {child.emotionTag && (
                                        <span className="thread-tag emotion">
                                          {child.emotionTag}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                  <div className="thread-history-text">"{child.message}"</div>
                                </div>
                              ))}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Clinical Signals & Status Tags */}
                    <div className="alert-meta">
                      <span className="alert-tag type">{TYPE_LABELS[a.alertType] || a.alertType}</span>
                      <span className={`alert-tag sev-${effectiveSeverity?.toLowerCase()}`}>{effectiveSeverity}</span>
                      {a.emotionTag && (
                        <span className="alert-tag emotion">
                          {a.emotionTag}
                        </span>
                      )}
                      {a.energyScore && (
                        <span className={`alert-tag ${a.energyScore >= 8 ? 'intensity-high' : 'type'}`}>Intensity {a.energyScore}/10</span>
                      )}
                      {renderOutreachStatusTag(a)}
                      {renderOutreachStatusTag(a, caseDeclineCount)}
                      {a.archived && (
                        <span className="alert-tag archived-tag">
                          <i className="fas fa-box-archive"></i> Archived
                        </span>
                      )}
                    </div>

                    {/* Active Callouts: Only display when case is active (not resolved/archived) */}
                    {a.status !== 'RESOLVED' && a.status !== 'ARCHIVED' && (
                      <>
                        {isChatWaiting && (
                          <div className="alert-waiting-chat-callout">
                            <div className="waiting-chat-callout-text">
                              <strong>Live Student in Anonymous Chat Queue</strong>
                              <span>This student requested an anonymous consultation and sent a crisis-flagged message. Click "Accept Chat" to enter their room.</span>
                            </div>
                          </div>
                        )}

                        {outreachStatus === 'DECLINED' && (
                          <div className="alert-declined-callout">
                            {(outreachStatus === 'DECLINED' || outreachStatus === 'ALT_CARE_SENT') && (
                              <div className={`alert-declined-callout ${isRepeatedDecline ? 'is-repeated' : ''} ${isCritical && isRepeatedDecline ? 'is-critical-repeat' : ''}`}>
                                <div className="declined-callout-text">
                                  <strong>Student declined counseling reach-out (prefers to vent only).</strong>
                                  {(outreachStatus === 'DECLINED' || outreachStatus === 'ALT_CARE_SENT') && (
                                    <div className={`alert-declined-callout ${isRepeatedDecline ? 'is-repeated' : ''} ${isCritical && isRepeatedDecline ? 'is-critical-repeat' : ''}`}>
                                      <div className="declined-callout-text">
                                        <strong>
                                          {isRepeatedDecline
                                            ? `Student repeatedly declined live consultation (${caseDeclineCount} invitations declined).`
                                            : 'Student declined live consultation check-in (1 invitation declined).'}
                                        </strong>
                                        <span>
                                          Stated boundary: "{caseDeclineReason}".{' '}
                                          {isCritical && isRepeatedDecline
                                            ? 'Critical Duty-of-Care Protocol (RA 11036): Acute crisis risk combined with repeated declines. Dispatch a one-way Asynchronous Care Package and initiate Lead Supervisor safety escalation rather than repeating chat invites.'
                                            : isRepeatedDecline
                                              ? 'Autonomy Protocol: Avoid sending repetitive live chat requests. Dispatch a one-way Asynchronous Care Package, reassign to a colleague, or place under passive observational watch.'
                                              : 'Select Alternative Care to dispatch a one-way self-guided support note without pressuring the student to reply.'}
                                        </span>
                                        {altAction && (
                                          <div className="declined-alt-status-line">
                                            <strong>
                                              {isRepeatedDecline
                                                ? `Student repeatedly declined live consultation (${caseDeclineCount} invitations declined).`
                                                : 'Student declined live consultation check-in (1 invitation declined).'}
                                              {altAction === 'CARE_PACKAGE_SENT'
                                                ? `Async Care Package Sent${altExerciseTitle ? ` (${altExerciseTitle})` : ''}`
                                                : altAction === 'REASSIGNED_COUNSELOR'
                                                  ? 'Colleague Reassignment Applied'
                                                  : 'Passive Observational Watch Active'}
                                            </strong>
                                            <span>
                                              Clinical oversight: Student opted out of chat. Monitored for safety; escalate if acute danger is present.
                                              Stated boundary: "{caseDeclineReason}".{' '}
                                              {isCritical && isRepeatedDecline
                                                ? 'Critical Duty-of-Care Protocol (RA 11036): Acute crisis risk combined with repeated declines. Dispatch a one-way Asynchronous Care Package and initiate Lead Supervisor safety escalation rather than repeating chat invites.'
                                                : isRepeatedDecline
                                                  ? 'Autonomy Protocol: Avoid sending repetitive live chat requests. Dispatch a one-way Asynchronous Care Package, reassign to a colleague, or place under passive observational watch.'
                                                  : 'Select Alternative Care to dispatch a one-way self-guided support note without pressuring the student to reply.'}
                                            </span>
                                            {altAction && (
                                              <div className="declined-alt-status-line">
                                                <strong>
                                                  {altAction === 'CARE_PACKAGE_SENT'
                                                    ? `Async Care Package Sent${altExerciseTitle ? ` (${altExerciseTitle})` : ''}`
                                                    : altAction === 'REASSIGNED_COUNSELOR'
                                                      ? 'Colleague Reassignment Applied'
                                                      : 'Passive Observational Watch Active'}
                                                </strong>
                                                {altByName ? ` by ${formatStaffName(altByName, altByName)}` : ''}
                                                {altCareNote ? `: ${altCareNote}` : ''}
                                              </div>
                                            )}
                                            {altByName ? ` by ${formatStaffName(altByName, altByName)}` : ''}
                                            {altCareNote ? `: ${altCareNote}` : ''}
                                          </div>
                            </div>
                          )}
                            )}
                                    </div>
                        </div>
                      )}

                                {outreachStatus === 'ACTIVE' && activeTab === 'inProgress' && (
                                  <div className="alert-active-chat-callout">
                                    <div className="active-callout-text">
                                      <strong>Student accepted outreach: Active counseling session in progress.</strong>
                                      <span>A clinician is currently connected in anonymous chat with this student.</span>
                                    </div>
                                  </div>
                                )}

                                {outreachStatus === 'INVITED' && (
                                  <div className="alert-invited-callout">
                                    <div className="invited-callout-text">
                                      <strong>Outreach invitation sent: Awaiting student response.</strong>
                                      <span>An invitation check-in has been sent to the student. Waiting for student to accept or decline.</span>
                                    </div>
                                  </div>
                                )}

                                {outreachStatus === 'CONCLUDED' && (
                                  <div className="alert-concluded-callout">
                                    <div className="concluded-callout-text">
                                      <strong>Counseling session concluded.</strong>
                                      <span>The anonymous counseling conversation with this student has completed. Review notes and resolve case when ready.</span>
                                    </div>
                                  </div>
                                )}
                              </>
                            )}

                            {/* Dedicated Bottom Report Details: Student + Assigned Clinician */}
                            <div className={`alert-assigned-banner ${bannerClass}`}>
                              <div className="assigned-lead">
                                <span className="alert-tag student-tag">
                                  Student: <strong>{a.pseudonym || 'Anonymous'}</strong>
                                </span>
                                {assignmentText}
                              </div>
                              {timestampText && (
                                <div className="assigned-time">
                                  {a.resolvedBy ? `Resolved ${timestampText}` : `Claimed ${timestampText}`}
                                </div>
                              )}
                              {a.archived && a.archivedBy && (
                                <div className="assigned-time" style={{ marginLeft: 'auto', color: '#728590' }}>
                                  <i className="fas fa-box-archive"></i> Archived {a.archivedAt ? timeAgo(a.archivedAt) : ''} by {formatStaffName(a.archivedBy)}
                                </div>
                              )}
                            </div>

                            {/* Resolution Notes (if any) */}
                            {a.resolutionNotes && formatResolutionNotes(a.resolutionNotes) && (
                              <div className="alert-notes-box">
                                <div className="notes-content">
                                  <span className="notes-label">Resolution Notes:</span>
                                  {formatResolutionNotes(a.resolutionNotes)}
                                </div>
                              </div>
                            )}
                          </div>

                  {/* Action Buttons */}
                        {showActions && (
                          <div className="alert-actions">
                            {canAck && (
                              <button
                                className="btn-alert ack"
                                onClick={() => (isGroup ? handleAcknowledgeCase(item) : handleAcknowledge(a.alertId))}
                                title="Acknowledge incoming alert case"
                              >
                                <i className="fas fa-eye"></i> Ack{totalCount > 1 ? ` All (${totalCount})` : ''}
                              </button>
                            )}

                            {outreachStatus === 'DECLINED' ? (
                              { outreachStatus === 'DECLINED' || outreachStatus === 'ALT_CARE_SENT' ? (
                                { outreachStatus === 'DECLINED' || outreachStatus === 'ALT_CARE_SENT' ? (
                                  <>
                                    <button
                                      type="button"
                                      className="btn-alert chat"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        openAltCareModal(a, effectiveSeverity, caseDeclineCount, caseDeclineReason);
                                      }}
                                      title="Send Asynchronous Care Package, reassign colleague, or log passive observational watch"
                                    >
                                      <i className="fas fa-spa"></i> {outreachStatus === 'ALT_CARE_SENT' ? 'Update Alt. Care' : 'Alternative Care'}
                                    </button>
                                    <button
                                      type="button"
                                      className="btn-alert resolve"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleQuickResolveDeclined(targetAlertId, a.pseudonym);
                                      }}
                                      title="Close case safely as monitored"
                                    >
                                      <i className="fas fa-check-double"></i> Resolve (Monitored)
                                    </button>
                                    <button
                                      type="button"
                                      className="btn-alert resolve"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        openResolveModal(targetAlertId, 'resolve', a.pseudonym);
                                      }}
                                      title="Resolve with custom clinical notes"
                                    >
                                      <i className="fas fa-clipboard"></i> Notes
                                    </button>
                                    <button
                                      type="button"
                                      className="btn-alert resolve"
                                      disabled={initiatingAlertId === targetAlertId}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setReOutreachModal({
                                          open: true,
                                          alertId: targetAlertId,
                                          pseudonym: a.pseudonym || 'Student',
                                          message: caseDeclineReason || 'Prefers to vent only',
                                          declineCount: caseDeclineCount,
                                          declineReason: caseDeclineReason || 'Prefers to vent only',
                                          severity: effectiveSeverity
                                        });
                                      }}
                                      title="Review ethical guardrail before sending another live chat invite"
                                    >
                                      {initiatingAlertId === targetAlertId ? 'Re-inviting...' : 'Re-invite...'}
                                    </button>
                                  </>
                                ) : outreachStatus === 'WAITING' || isChatWaiting ? (
                                  <>
                                    <button
                                      type="button"
                                      className="btn-alert chat"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        openAltCareModal(a, effectiveSeverity, caseDeclineCount, caseDeclineReason);
                                      }}
                                      title="Send Asynchronous Care Package, reassign colleague, or log passive observational watch"
                                    >
                                      <i className="fas fa-spa"></i> {outreachStatus === 'ALT_CARE_SENT' ? 'Update Alt. Care' : 'Alternative Care'}
                                    </button>
                                    <button
                                      type="button"
                                      className="btn-alert resolve"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleQuickResolveDeclined(targetAlertId, a.pseudonym);
                                      }}
                                      title="Student chose to vent only. Close case safely as monitored."
                                      title="Close case safely as monitored"
                                    >
                                      <i className="fas fa-check-double"></i> Mark Resolved (Monitored)
                                      <i className="fas fa-check-double"></i> Resolve (Monitored)
                                    </button>
                                    <button
                                      type="button"
                                      className="btn-alert resolve"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        openResolveModal(targetAlertId, 'resolve', a.pseudonym);
                                      }}
                                      title="Add custom notes"
                                      title="Resolve with custom clinical notes"
                                    >
                                      <i className="fas fa-clipboard"></i> Notes
                                    </button>
                                    <button
                                      type="button"
                                      className="btn-alert chat"
                                      className="btn-alert resolve"
                                      disabled={initiatingAlertId === targetAlertId}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setReOutreachModal({
                                          open: true,
                                          alertId: targetAlertId,
                                          pseudonym: a.pseudonym || 'Student',
                                          message: 'Student previously declined outreach and preferred to vent only.'
                      message: caseDeclineReason || 'Prefers to vent only',
                                          declineCount: caseDeclineCount,
                                          declineReason: caseDeclineReason || 'Prefers to vent only',
                                          severity: effectiveSeverity
                                        });
                                      }}
                                      title="Review before sending re-invitation to a student who preferred to vent"
                                      title="Review ethical guardrail before sending another live chat invite"
                                    >
                                      {initiatingAlertId === targetAlertId ? (
                                        'Re-inviting...'
                                      ) : (
                                        'Re-invite...'
                                      )}
                                      {initiatingAlertId === targetAlertId ? 'Re-inviting...' : 'Re-invite...'}
                                    </button>
                                  </>
                                ) : outreachStatus === 'WAITING' || isChatWaiting ? (
                                  <>
                                    {canResolve && (
                                      <button
                                        type="button"
                                        className="btn-alert resolve"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          openResolveModal(targetAlertId, 'resolve', a.pseudonym);
                                        }}
                                      >
                                        <i className="fas fa-check"></i> Resolve{totalCount > 1 ? ` Case (${totalCount})` : ''}
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      className="btn-alert chat"
                                      disabled={initiatingAlertId === targetAlertId}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleInitiateChat(targetAlertId);
                                      }}
                                      title="Accept consultation and join student waiting in anonymous chat"
                                    >
                                      {initiatingAlertId === targetAlertId ? (
                                        <>
                                          <i className="fas fa-spinner fa-spin"></i> Joining Chat...
                                        </>
                                      ) : (
                                        <>
                                          <i className="fas fa-comments"></i> Accept Chat
                                        </>
                                      )}
                                    </button>
                                  </>
                                ) : outreachStatus === 'ACTIVE' ? (
                                  <>
                                    <button
                                      type="button"
                                      className="btn-alert chat"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        navigate(targetChatSessionId ? `/anon-chat?session=${targetChatSessionId}` : '/anon-chat');
                                      }}
                                      title="Open active chat consultation"
                                    >
                                      <i className="fas fa-comments"></i> Open Chat
                                    </button>
                                    {canResolve && (
                                      <button
                                        type="button"
                                        className="btn-alert resolve"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          openResolveModal(targetAlertId, 'resolve', a.pseudonym);
                                        }}
                                      >
                                        <i className="fas fa-check"></i> Resolve{totalCount > 1 ? ` Case (${totalCount})` : ''}
                                      </button>
                                    )}
                                  </>
                                ) : outreachStatus === 'INVITED' ? (
                                  <>
                                    <button
                                      type="button"
                                      className="btn-alert chat"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        navigate(targetChatSessionId ? `/anon-chat?session=${targetChatSessionId}` : '/anon-chat');
                                      }}
                                    >
                                      <i className="fas fa-comments"></i> Monitor Session
                                    </button>
                                    <button
                                      type="button"
                                      className="btn-alert"
                                      style={{ background: '#F4F7F7', color: '#728590', borderColor: '#E1E8EB', cursor: 'not-allowed' }}
                                      style={{ background: 'transparent', color: '#728590', borderColor: '#E1E8EB', cursor: 'not-allowed' }}
                                      disabled
                                      title="Outreach invitation is currently pending student response"
                                    >
                                      <i className="fas fa-hourglass-half"></i> Invite Pending
                                    </button>
                                    {canResolve && (
                                      <button
                                        type="button"
                                        className="btn-alert resolve"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          openResolveModal(targetAlertId, 'resolve', a.pseudonym);
                                        }}
                                      >
                                        <i className="fas fa-check"></i> Resolve{totalCount > 1 ? ` Case (${totalCount})` : ''}
                                      </button>
                                    )}
                                  </>
                                ) : outreachStatus === 'CONCLUDED' ? (
                                  <>
                                    {canResolve && (
                                      <button
                                        type="button"
                                        className="btn-alert resolve"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          openResolveModal(targetAlertId, 'resolve', a.pseudonym);
                                        }}
                                        title="Session completed. Conclude and resolve case."
                                      >
                                        <i className="fas fa-check-double"></i> Resolve Case{totalCount > 1 ? ` (${totalCount})` : ''}
                                      </button>
                                    )}
                                    {targetChatSessionId && (
                                      <button
                                        type="button"
                                        className="btn-alert"
                                        style={{ background: '#F0FDFA', color: '#0D9488', borderColor: '#CCFBF1' }}
                                        style={{ background: 'transparent', color: '#0D9488', borderColor: '#CBD5E1' }}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          navigate(`/anon-chat?session=${targetChatSessionId}`);
                                        }}
                                        title="View completed conversation history"
                                      >
                                        <i className="fas fa-comments"></i> View Chat
                                      </button>
                                    )}
                                    {canResolve && a.pseudonym && (
                                      <button
                                        type="button"
                                        className="btn-alert chat"
                                        disabled={initiatingAlertId === targetAlertId}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleInitiateChat(targetAlertId);
                                        }}
                                        title="Follow up with a new outreach invitation if needed"
                                      >
                                        {initiatingAlertId === targetAlertId ? (
                                          <>
                                            <i className="fas fa-spinner fa-spin"></i> Reaching Out...
                                          </>
                                        ) : (
                                          <>
                                            <i className="fas fa-paper-plane"></i> Follow-up
                                          </>
                                        )}
                                      </button>
                                    )}
                                  </>
                                ) : (
                                  <>
                                    {canResolve && (
                                      <button
                                        type="button"
                                        className="btn-alert resolve"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          openResolveModal(targetAlertId, 'resolve', a.pseudonym);
                                        }}
                                      >
                                        <i className="fas fa-check"></i> Resolve{totalCount > 1 ? ` Case (${totalCount})` : ''}
                                      </button>
                                    )}
                                    {canResolve && a.pseudonym && (
                                      <button
                                        type="button"
                                        className="btn-alert chat"
                                        disabled={initiatingAlertId === targetAlertId}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleInitiateChat(targetAlertId);
                                        }}
                                      >
                                        {initiatingAlertId === targetAlertId ? (
                                          <>
                                            <i className="fas fa-spinner fa-spin"></i> Reaching Out...
                                          </>
                                        ) : (
                                          <>
                                            <i className="fas fa-hand-holding-heart"></i> Reach Out
                                          </>
                                        )}
                                      </button>
                                    )}
                                  </>
                                )}

                            {canResolve && (
                              <button
                                type="button"
                                className="btn-alert escalate"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openResolveModal(targetAlertId, 'escalate', a.pseudonym);
                                  const defaultEscalateNote =
                                    isCritical && isRepeatedDecline
                                      ? `Critical risk with ${caseDeclineCount} declined consultation invites (${caseDeclineReason}). Escalating to Lead Supervisor under RA 11036 safety protocol.`
                                      : '';
                                  openResolveModal(targetAlertId, 'escalate', a.pseudonym, defaultEscalateNote);
                                }}
                              >
                                <i className="fas fa-arrow-up"></i> Escalate
                              </button>
                            )}
                          </div>
                        )}

                        {/* History Actions: Archive, Restore, Delete */}
                        {isHistory && (
                          <div className="alert-actions history-actions">
                            {a.archived ? (
                              <>
                                <button
                                  type="button"
                                  className="btn-alert restore"
                                  disabled={historyActionLoadingId === `restore-${targetAlertId}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleRestoreCase(targetAlertId, a.pseudonym);
                                  }}
                                  title="Restore case back to active history"
                                >
                                  {historyActionLoadingId === `restore-${targetAlertId}` ? (
                                    <><i className="fas fa-spinner fa-spin"></i> Restoring...</>
                                  ) : (
                                    <><i className="fas fa-rotate-left"></i> Restore</>
                                  )}
                                </button>
                                <button
                                  type="button"
                                  className="btn-alert delete"
                                  disabled={historyActionLoadingId === `delete-${targetAlertId}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openDeleteModal(targetAlertId, a.pseudonym, totalCount);
                                  }}
                                  title="Permanently delete this archived case from database"
                                >
                                  <i className="fas fa-trash-alt"></i> Delete Permanently
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  className="btn-alert archive"
                                  disabled={historyActionLoadingId === `archive-${targetAlertId}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleArchiveCase(targetAlertId, a.pseudonym);
                                  }}
                                  title="Archive this case to clean up history view"
                                >
                                  {historyActionLoadingId === `archive-${targetAlertId}` ? (
                                    <><i className="fas fa-spinner fa-spin"></i> Archiving...</>
                                  ) : (
                                    <><i className="fas fa-box-archive"></i> Archive</>
                                  )}
                                </button>
                                <button
                                  type="button"
                                  className="btn-alert delete"
                                  disabled={historyActionLoadingId === `delete-${targetAlertId}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openDeleteModal(targetAlertId, a.pseudonym, totalCount);
                                  }}
                                  title="Permanently delete this case from database"
                                >
                                  <i className="fas fa-trash-alt"></i> Delete
                                </button>
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    );
  };

  // Unified Case Partitioning & Cross-Tab Deduplication
  // Track pseudonyms with active casework in inProgressAlerts
  const inProgressPseudonymSet = useMemo(() => {
    const set = new Set();
                    for (const a of inProgressAlerts) {
      if (a.pseudonym) set.add(a.pseudonym);
    }
                    return set;
  }, [inProgressAlerts]);

  // Needs Action only contains alerts for students who DO NOT currently have an open in-progress case
  const activeNeedsActionAlerts = useMemo(() => {
    return needsActionAlerts.filter(
      (a) => a.status === 'ACTIVE' && (!a.pseudonym || !inProgressPseudonymSet.has(a.pseudonym))
                    );
  }, [needsActionAlerts, inProgressPseudonymSet]);

  const filteredNeedsAction = useMemo(() => {
    if (currentSevFilter === 'ALL') return activeNeedsActionAlerts;
    return activeNeedsActionAlerts.filter((a) => a.severity === currentSevFilter);
  }, [activeNeedsActionAlerts, currentSevFilter]);

  // Any incoming ACTIVE alerts for students who already have an in-progress case get routed to In-Progress
  const extraInProgressAlerts = useMemo(() => {
    return needsActionAlerts.filter(
      (a) => a.pseudonym && inProgressPseudonymSet.has(a.pseudonym)
                    );
  }, [needsActionAlerts, inProgressPseudonymSet]);

  const combinedInProgressAlerts = useMemo(() => {
    const seen = new Set();
                    const combined = [];
                    for (const a of inProgressAlerts) {
      const id = a.alertId || a.id;
                    if (id && !seen.has(id)) {
                      seen.add(id);
                    combined.push(a);
      }
    }
                    for (const a of extraInProgressAlerts) {
      const id = a.alertId || a.id;
                    if (id && !seen.has(id)) {
                      seen.add(id);
                    combined.push(a);
      }
    }
                    const sevWeight = {CRITICAL: 4, HIGH: 3, MODERATE: 2, LOW: 1, INFO: 0 };
    combined.sort((a, b) => {
      const wA = sevWeight[a.severity?.toUpperCase()] || 0;
                    const wB = sevWeight[b.severity?.toUpperCase()] || 0;
                    if (wA !== wB) return wB - wA;
                    const tA = parseDateString(a.createdAt)?.getTime() || 0;
                    const tB = parseDateString(b.createdAt)?.getTime() || 0;
                    return tB - tA;
    });
                    return combined;
  }, [inProgressAlerts, extraInProgressAlerts]);

                    const isDeclinedOrAltCareCase = useCallback(
    (a) => {
      const st = getCaseOutreachStatus(a);
                    return st === 'DECLINED' || st === 'ALT_CARE_SENT';
    },
                    [getCaseOutreachStatus]
                    );

  const activeWorkInProgressAlerts = useMemo(() => {
    return combinedInProgressAlerts.filter((a) => !isDeclinedOrAltCareCase(a));
  }, [combinedInProgressAlerts, isDeclinedOrAltCareCase]);

  const declinedQueueAlerts = useMemo(() => {
    return combinedInProgressAlerts.filter((a) => isDeclinedOrAltCareCase(a));
  }, [combinedInProgressAlerts, isDeclinedOrAltCareCase]);

  const filteredInProgress = useMemo(() => {
    if (currentProgressFilter === 'ALL') return combinedInProgressAlerts;
                    return combinedInProgressAlerts.filter(
                    if (currentProgressFilter === 'ALL') return activeWorkInProgressAlerts;
                    return activeWorkInProgressAlerts.filter(
                    if (currentProgressFilter === 'ALL') return activeWorkInProgressAlerts;
                    return activeWorkInProgressAlerts.filter(
      (a) => getCaseOutreachStatus(a) === currentProgressFilter
                    );
  }, [combinedInProgressAlerts, currentProgressFilter, getCaseOutreachStatus]);
                    );
  }, [activeWorkInProgressAlerts, currentProgressFilter, getCaseOutreachStatus]);

  // Resolved History alerts
  const resolvedHistoryAlerts = useMemo(() => {
    return historyAlerts.filter(
      (a) => a.status === 'RESOLVED' || a.status === 'ESCALATED'
                    );
  }, [historyAlerts]);

  const activeHistoryAlerts = useMemo(() => {
    return resolvedHistoryAlerts.filter((a) => !a.archived);
  }, [resolvedHistoryAlerts]);

  const archivedHistoryAlerts = useMemo(() => {
    return resolvedHistoryAlerts.filter((a) => !!a.archived);
  }, [resolvedHistoryAlerts]);

                    // Incident Case Threading: group alerts by student for triage panels
                    const groupedNeedsAction = useMemo(
    () => groupAlertsByStudent(filteredNeedsAction),
                    [groupAlertsByStudent, filteredNeedsAction]
                    );

                    const groupedInProgress = useMemo(
    () => groupAlertsByStudent(filteredInProgress),
                    [groupAlertsByStudent, filteredInProgress]
                    );

                    // Group all active resolved alerts by student
                    const allHistoryCases = useMemo(
    () => groupAlertsByStudent(activeHistoryAlerts),
                    [groupAlertsByStudent, activeHistoryAlerts]
                    );

                    // Group all archived alerts by student
                    const allArchivedCases = useMemo(
    () => groupAlertsByStudent(archivedHistoryAlerts),
                    [groupAlertsByStudent, archivedHistoryAlerts]
                    );

  const groupedHistory = useMemo(() => {
    if (currentHistoryFilter === 'ARCHIVED') {
      return allArchivedCases;
    }
                    if (currentHistoryFilter === 'RESOLVED') {
      return allHistoryCases.filter((g) => g.allAlerts.some((al) => al.status === 'RESOLVED'));
    }
                    if (currentHistoryFilter === 'ESCALATED') {
      return allHistoryCases.filter((g) => g.allAlerts.some((al) => al.status === 'ESCALATED'));
    }
                    return allHistoryCases;
  }, [currentHistoryFilter, allHistoryCases, allArchivedCases]);

  // Unread notification tracker for resolved history (Option A)
  const unseenResolvedCount = useMemo(() => {
    if (activeTab === 'history') return 0;
                    if (!lastSeenHistoryAt) return 0;
    return allHistoryCases.filter((c) => {
      const al = c.primaryAlert || { };
                    const resTime = parseDateString(al.resolvedAt || al.createdAt)?.getTime() || 0;
      return resTime > lastSeenHistoryAt;
    }).length;
  }, [allHistoryCases, activeTab, lastSeenHistoryAt]);

                    // In-progress case-level counters for sub-filter pills
                    // In-progress case-level counters for sub-filters
                    const allInProgressCases = useMemo(
    () => groupAlertsByStudent(combinedInProgressAlerts),
                    [groupAlertsByStudent, combinedInProgressAlerts]
                    // In-progress case-level counters for sub-filters
                    const allInProgressCases = useMemo(
    () => groupAlertsByStudent(activeWorkInProgressAlerts),
                    [groupAlertsByStudent, activeWorkInProgressAlerts]
                    );
                    [groupAlertsByStudent, activeWorkInProgressAlerts]
                    );

  // Declined Outreach case-level grouping and counters
  const allDeclinedCases = useMemo(() => {
    const grouped = groupAlertsByStudent(declinedQueueAlerts);
    // Prioritize Critical + Repeated declines at the top of Declined Outreach
    return grouped.slice().sort((gA, gB) => {
      const dA = Math.max(...gA.allAlerts.map((al) => al.declineCount || 0), 1);
      const dB = Math.max(...gB.allAlerts.map((al) => al.declineCount || 0), 1);
      const critA = gA.allAlerts.some((al) => al.severity === 'CRITICAL') ? 1 : 0;
      const critB = gB.allAlerts.some((al) => al.severity === 'CRITICAL') ? 1 : 0;
                    if (critA !== critB) return critB - critA;
      if ((dA >= 2) !== (dB >= 2)) return dB >= 2 ? 1 : -1;
                    if (dA !== dB) return dB - dA;
                    const tA = parseDateString(gA.primaryAlert?.createdAt)?.getTime() || 0;
                    const tB = parseDateString(gB.primaryAlert?.createdAt)?.getTime() || 0;
                    return tB - tA;
    });
  }, [groupAlertsByStudent, declinedQueueAlerts]);

  const getGroupDeclineCount = useCallback((group) => {
    if (!group) return 1;
                    const sState = group.pseudonym ? studentStateMap[group.pseudonym] : null;
                    return Math.max(
      ...group.allAlerts.map((al) => al.declineCount || 0),
                    sState ? sState.declineCount || 0 : 0,
                    1
                    );
  }, [studentStateMap]);

                    const isGroupAltCareActive = useCallback(
    (group) => {
      if (!group) return false;
                    const st = getCaseOutreachStatus(group.primaryAlert);
                    if (st === 'ALT_CARE_SENT') return true;
      return group.allAlerts.some((al) => Boolean(al.alternativeAction));
    },
                    [getCaseOutreachStatus]
                    );

                    const countAllDeclinedCases = allDeclinedCases.length;
                    const countRepeatedDeclinedCases = useMemo(
    () => allDeclinedCases.filter((g) => getGroupDeclineCount(g) >= 2).length,
                    [allDeclinedCases, getGroupDeclineCount]
                    );
                    const countSingleDeclinedCases = useMemo(
    () => allDeclinedCases.filter((g) => getGroupDeclineCount(g) < 2).length,
                    [allDeclinedCases, getGroupDeclineCount]
                    );
                    const countAltCareCases = useMemo(
    () => allDeclinedCases.filter((g) => isGroupAltCareActive(g)).length,
                    [allDeclinedCases, isGroupAltCareActive]
                    );

  const groupedDeclined = useMemo(() => {
    if (currentDeclinedFilter === 'REPEATED') {
      return allDeclinedCases.filter((g) => getGroupDeclineCount(g) >= 2);
    }
                    if (currentDeclinedFilter === 'SINGLE') {
      return allDeclinedCases.filter((g) => getGroupDeclineCount(g) < 2);
    }
                    if (currentDeclinedFilter === 'ALT_CARE') {
      return allDeclinedCases.filter((g) => isGroupAltCareActive(g));
    }
                    return allDeclinedCases;
  }, [allDeclinedCases, currentDeclinedFilter, getGroupDeclineCount, isGroupAltCareActive]);

                    const countAllCases = allInProgressCases.length;
  const countDeclinedCases = useMemo(() => {
    return allInProgressCases.filter(
      (g) => getCaseOutreachStatus(g.primaryAlert) === 'DECLINED'
                    ).length;
  }, [allInProgressCases, getCaseOutreachStatus]);
                    const countAllCases = allInProgressCases.length;

  const countActiveCases = useMemo(() => {
    return allInProgressCases.filter(
      (g) => getCaseOutreachStatus(g.primaryAlert) === 'ACTIVE'
                    ).length;
  }, [allInProgressCases, getCaseOutreachStatus]);

  const countInvitedCases = useMemo(() => {
    return allInProgressCases.filter(
      (g) => getCaseOutreachStatus(g.primaryAlert) === 'INVITED'
                    ).length;
  }, [allInProgressCases, getCaseOutreachStatus]);

  const countConcludedCases = useMemo(() => {
    return allInProgressCases.filter(
      (g) => getCaseOutreachStatus(g.primaryAlert) === 'CONCLUDED'
                    ).length;
  }, [allInProgressCases, getCaseOutreachStatus]);

                    return (
                    <div className="alerts-layout">
                      {/* Header */}
                      <header className="alerts-header" id="alertsHeader">
                        <div className="alerts-header-inner">
                          <div className="alerts-header-left">
                            <div className="alerts-header-icon">
                              <i className="fas fa-bell"></i>
                            </div>
                            <div>
                              <h1>Crisis Alerts</h1>
                              <p>Real-time crisis monitoring &amp; response management</p>
                            </div>
                          </div>
                          <div className="stats-chips" id="statsChips">
                            <div className="stat-chip">
                              <span className="stat-num" id="statNeedsAction">
                                {groupedNeedsAction.length}
                              </span>
                              Needs Action
                            </div>
                            <div className="stat-chip">
                              <span className="stat-num" id="statInProgress">
                                {groupedInProgress.length}
                                {allInProgressCases.length}
                              </span>
                              In Progress
                            </div>
                            <div className="stat-chip">
                              <span className="stat-num" id="statDeclined">
                                {countAllDeclinedCases}
                              </span>
                              Declined
                            </div>
                            <div className="stat-chip">
                              <span className="stat-num" id="statCritical">
                                {stats.todayCritical || 0}
                              </span>
                              Critical Today
                            </div>
                          </div>
                        </div>
                      </header>

                      {/* Tabs */}
                      <div className="alerts-tabs" id="alertTabs">
                        <button
                          className={`alert-tab ${activeTab === 'needsAction' ? 'active' : ''}`}
                          id="tabNeedsAction"
                          onClick={() => handleTabSwitch('needsAction')}
                        >
                          <i className="fas fa-bell"></i> Needs Action
                          {groupedNeedsAction.length > 0 && (
                            <span className="tab-count" id="needsActionCount">
                              {groupedNeedsAction.length}
                              ({groupedNeedsAction.length})
                            </span>
                          )}
                        </button>
                        <button
                          className={`alert-tab ${activeTab === 'inProgress' ? 'active' : ''}`}
                          id="tabInProgress"
                          onClick={() => handleTabSwitch('inProgress')}
                        >
                          <i className="fas fa-clock-rotate-left"></i> In Progress
                          {groupedInProgress.length > 0 && (
                            {
                              allInProgressCases.length > 0 && (
                                <span className="tab-count" id="inProgressCount">
                                  {groupedInProgress.length}
                                  ({allInProgressCases.length})
                                </span>
                              )
                            }
        </button>
                        {allInProgressCases.length > 0 && (
                          <span className="tab-count" id="inProgressCount">
                            ({allInProgressCases.length})
                          </span>
                        )}
                      </button>
                      <button
                        className={`alert-tab ${activeTab === 'declined' ? 'active' : ''}`}
                        id="tabDeclinedOutreach"
                        onClick={() => handleTabSwitch('declined')}
                      >
                        <i className="fas fa-user-shield"></i> Declined Outreach
                        {countAllDeclinedCases > 0 && (
                          <span className="tab-count" id="declinedOutreachCount">
                            ({countAllDeclinedCases}{countRepeatedDeclinedCases > 0 ? ` • ${countRepeatedDeclinedCases} repeat` : ''})
                          </span>
                        )}
                      </button>
                      <button
                        className={`alert-tab ${activeTab === 'history' ? 'active' : ''}`}
                        id="tabHistory"
                        onClick={() => handleTabSwitch('history')}
                      >
                        <i className="fas fa-box-archive"></i> Resolved History
                        {unseenResolvedCount > 0 && (
                          <span className="tab-count tab-count-history" id="historyCount">
                            {unseenResolvedCount}
                            ({unseenResolvedCount})
                          </span>
                        )}
                      </button>
                    </div>

                    {/* Content */}
                    <div className="alerts-content">
                      {/* Needs Action Panel */}
                      <div
                        className={`alert-panel ${activeTab === 'needsAction' ? 'active' : ''}`}
                        id="panelNeedsAction"
                      >
                        <div className="severity-filters" id="sevFilters">
                          {['ALL', 'CRITICAL', 'HIGH', 'MODERATE', 'LOW'].map((sev) => {
                            const count =
                              sev === 'ALL'
                                ? activeNeedsActionAlerts.length
                                : activeNeedsActionAlerts.filter((al) => al.severity === sev).length;
                            const label =
                              sev === 'ALL'
                                ? 'All'
                                : sev === 'CRITICAL'
                                  ? 'Critical'
                                  : sev === 'HIGH'
                                    ? 'High'
                                    : sev === 'MODERATE'
                                      ? 'Moderate'
                                      : 'Low';
                            return (
                              <button
                                key={sev}
                                className={`sev-pill ${currentSevFilter === sev ? 'active' : ''} ${sev !== 'ALL' ? `sev-pill-${sev.toLowerCase()}` : ''}`}
                                onClick={() => setCurrentSevFilter(sev)}
                              >
                                {label}
                                <span className="pill-count">{count}</span>
                                {label}{' '}
                                <span className="pill-count">({count})</span>
                              </button>
                            );
                          })}
                        </div>
                        <div id="needsActionContainer">
                          {groupedNeedsAction.length === 0 ? (
                            <div className="alerts-empty">
                              <i className="fas fa-check-circle" style={{ color: '#10b981' }}></i>
                              <p>
                                {currentSevFilter !== 'ALL'
                                  ? `No ${currentSevFilter.toLowerCase()} alerts`
                                  : 'All clear; no incoming alerts needing action'}
                              </p>
                            </div>
                          ) : (
                            groupedNeedsAction.map((group) => renderAlertCard(group, true))
                          )}
                        </div>
                      </div>

                      {/* In Progress Panel */}
                      <div
                        className={`alert-panel ${activeTab === 'inProgress' ? 'active' : ''}`}
                        id="panelInProgress"
                      >
                        <div className="severity-filters" id="inProgressFilters">
                          <button
                            className={`sev-pill ${currentProgressFilter === 'ALL' ? 'active' : ''}`}
                            onClick={() => setCurrentProgressFilter('ALL')}
                          >
                            All In Progress <span className="pill-count" id="countProgAll">{countAllCases}</span>
                            All In Progress <span className="pill-count" id="countProgAll">({countAllCases})</span>
                          </button>
                          <button
                            className={`sev-pill pill-declined ${currentProgressFilter === 'DECLINED' ? 'active' : ''}`}
                            onClick={() => setCurrentProgressFilter('DECLINED')}
                          >
                            Outreach Declined <span className="pill-count" id="countProgDeclined">{countDeclinedCases}</span>
                          </button>
                          <button
                            className={`sev-pill pill-active-chat ${currentProgressFilter === 'ACTIVE' ? 'active' : ''}`}
                            onClick={() => setCurrentProgressFilter('ACTIVE')}
                          >
                            Active In-Session <span className="pill-count" id="countProgActive">{countActiveCases}</span>
                            Active In-Session <span className="pill-count" id="countProgActive">({countActiveCases})</span>
                          </button>
                          <button
                            className={`sev-pill pill-invited ${currentProgressFilter === 'INVITED' ? 'active' : ''}`}
                            onClick={() => setCurrentProgressFilter('INVITED')}
                          >
                            Invite Pending <span className="pill-count" id="countProgInvited">{countInvitedCases}</span>
                            Invite Pending <span className="pill-count" id="countProgInvited">({countInvitedCases})</span>
                          </button>
                          <button
                            className={`sev-pill pill-concluded ${currentProgressFilter === 'CONCLUDED' ? 'active' : ''}`}
                            onClick={() => setCurrentProgressFilter('CONCLUDED')}
                          >
                            Session Concluded <span className="pill-count" id="countProgConcluded">{countConcludedCases}</span>
                            Session Concluded <span className="pill-count" id="countProgConcluded">({countConcludedCases})</span>
                          </button>
                        </div>
                        <div id="inProgressContainer">
                          {groupedInProgress.length === 0 ? (
                            <div className="alerts-empty">
                              <i className="fas fa-check-double" style={{ color: '#10b981' }}></i>
                              <p>
                                {currentProgressFilter === 'DECLINED'
                                  ? 'No outreach declined alerts'
                                  : currentProgressFilter === 'ACTIVE'
                  {currentProgressFilter === 'ACTIVE'
                              {currentProgressFilter === 'ACTIVE'
                                  ? 'No active counseling sessions in progress'
                                  : currentProgressFilter === 'INVITED'
                                    ? 'No pending outreach invitations'
                                    : currentProgressFilter === 'CONCLUDED'
                                      ? 'No concluded counseling sessions pending resolution'
                                      : 'No alerts currently in progress'}
                    : 'No active counseling sessions or pending invitations'}
                                    : 'No active counseling sessions or pending invitations'}
                              </p>
                            </div>
                          ) : (
                            groupedInProgress.map((group) => renderAlertCard(group, true))
                          )}
                        </div>
                      </div>

                      {/* Declined Outreach & Alternative Care Panel */}
                      <div
                        className={`alert-panel ${activeTab === 'declined' ? 'active' : ''}`}
                        id="panelDeclined"
                      >
                        <div className="declined-section-intro">
                          <div className="declined-section-intro-title">
                            Declined Consultations &amp; Non-Intrusive Care Queue
                          </div>
                          <p className="declined-section-intro-desc">
                            Tracks students who declined live 1-on-1 check-ins, highlights repeated declines (2+), and provides asynchronous Calm-Down Kit care packages, colleague hand-offs, passive observational watch, and RA 11036 critical escalation.
                          </p>
                        </div>

                        <div className="severity-filters" id="declinedFilters">
                          <button
                            type="button"
                            className={`sev-pill ${currentDeclinedFilter === 'ALL' ? 'active' : ''}`}
                            onClick={() => setCurrentDeclinedFilter('ALL')}
                          >
                            All Declined <span className="pill-count">({countAllDeclinedCases})</span>
                          </button>
                          <button
                            type="button"
                            className={`sev-pill pill-declined ${currentDeclinedFilter === 'REPEATED' ? 'active' : ''}`}
                            onClick={() => setCurrentDeclinedFilter('REPEATED')}
                          >
                            Repeatedly Declined 2+ <span className="pill-count">({countRepeatedDeclinedCases})</span>
                          </button>
                          <button
                            type="button"
                            className={`sev-pill ${currentDeclinedFilter === 'SINGLE' ? 'active' : ''}`}
                            onClick={() => setCurrentDeclinedFilter('SINGLE')}
                          >
                            Single Decline <span className="pill-count">({countSingleDeclinedCases})</span>
                          </button>
                          <button
                            type="button"
                            className={`sev-pill pill-concluded ${currentDeclinedFilter === 'ALT_CARE' ? 'active' : ''}`}
                            onClick={() => setCurrentDeclinedFilter('ALT_CARE')}
                          >
                            Alt. Care Active <span className="pill-count">({countAltCareCases})</span>
                          </button>
                        </div>

                        <div id="declinedContainer">
                          {groupedDeclined.length === 0 ? (
                            <div className="alerts-empty">
                              <i className="fas fa-user-check"></i>
                              <p>
                                {currentDeclinedFilter === 'REPEATED'
                                  ? 'No students have repeatedly declined counseling outreach (2+)'
                                  : currentDeclinedFilter === 'SINGLE'
                                    ? 'No single-decline cases pending review'
                                    : currentDeclinedFilter === 'ALT_CARE'
                                      ? 'No cases currently have an active alternative care package or watch note'
                                      : 'No declined consultation invites requiring follow-up'}
                              </p>
                            </div>
                          ) : (
                            groupedDeclined.map((group) => renderAlertCard(group, true))
                          )}
                        </div>
                      </div>

                      {/* Resolved History Panel */}
                      <div
                        className={`alert-panel ${activeTab === 'history' ? 'active' : ''}`}
                        id="panelHistory"
                      >
                        <div className="severity-filters" id="historyFilters">
                          {[
                            { id: 'ALL', label: `All Active (${allHistoryCases.length})` },
                            { id: 'RESOLVED', label: `Resolved (${allHistoryCases.filter((g) => g.allAlerts.some((al) => al.status === 'RESOLVED')).length})` },
                            { id: 'ESCALATED', label: `Escalated (${allHistoryCases.filter((g) => g.allAlerts.some((al) => al.status === 'ESCALATED')).length})` },
                            { id: 'ARCHIVED', label: `Archived (${allArchivedCases.length})` }
                          ].map((f) => (
                            <button
                              key={f.id}
                              className={`sev-pill ${currentHistoryFilter === f.id ? 'active' : ''}`}
                              onClick={() => {
                                setCurrentHistoryFilter(f.id);
                              }}
                            >
                              {f.label}
                            </button>
                          ))}
                        </div>
                        <div id="historyContainer">
                          {groupedHistory.length === 0 ? (
                            <div className="alerts-empty">
                              <i className={`fas ${currentHistoryFilter === 'ARCHIVED' ? 'fa-box-archive' : 'fa-archive'}`} style={{ color: '#6366f1' }}></i>
                              <p>
                                {currentHistoryFilter === 'ARCHIVED'
                                  ? 'No archived cases found'
                                  : currentHistoryFilter === 'RESOLVED'
                                    ? 'No resolved cases found'
                                    : currentHistoryFilter === 'ESCALATED'
                                      ? 'No escalated cases found'
                                      : 'No active alert history found'}
                              </p>
                            </div>
                          ) : (
                            groupedHistory.map((group) => renderAlertCard(group, false, true))
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Resolution Modal */}
                    {pendingAction && (
                      <div className="modal-backdrop active" id="resolveModal">
                        <div className="modal-box">
                          <h3 id="modalTitle">
                            {pendingAction.action === 'resolve' ? 'Resolve Case / Alert' : 'Escalate Alert'}
                          </h3>
                          <p
                            style={{ fontSize: '0.78rem', color: '#728590', marginBottom: '0.75rem' }}
                            id="modalDesc"
                          >
                            {pendingAction.action === 'resolve'
                              ? pendingAction.pseudonym
                                ? `Resolving case for ${pendingAction.pseudonym}. Notes will be applied to all related posts.`
                                : 'Add notes about how this alert was handled.'
                              : 'Provide reason for escalation to higher authority.'}
                          </p>
                          <textarea
                            id="modalNotes"
                            placeholder="Resolution notes (optional)..."
                            value={resolutionNotes}
                            onChange={(e) => setResolutionNotes(e.target.value)}
                          ></textarea>
                          <div className="modal-btns">
                            <button className="cancel" onClick={closeResolveModal}>
                              Cancel
                            </button>
                            <button className="confirm" id="modalConfirm" onClick={handleConfirmAction}>
                              {pendingAction.action === 'resolve' ? 'Resolve' : 'Escalate'}
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Guardrail: Re-Outreach Confirmation Modal */}
                    {reOutreachModal.open && (
                      <div className="modal-backdrop active" id="reOutreachModal">
                        <div className="modal-box" style={{ maxWidth: '460px' }}>
                          <div className="modal-box" style={{ maxWidth: '480px' }}>
                            <h3
                              style={{
                                fontSize: '1.12rem',
                                fontSize: '1.1rem',
                                fontWeight: '700',
                                color: '#182A34',
                                marginBottom: '0.5rem',
                                marginBottom: '0.45rem',
                                letterSpacing: '-0.01em'
                              }}
                      <div className="modal-box" style={{ maxWidth: '480px' }}>
                              <h3
                                style={{
                                  fontSize: '1.1rem',
                                  fontWeight: '700',
                                  color: '#182A34',
                                  marginBottom: '0.45rem',
                                  letterSpacing: '-0.01em'
                                }}
                              >
                                {reOutreachModal.declineCount >= 2
                                  ? `Repeatedly Declined (${reOutreachModal.declineCount}x)`
                                  : 'Outreach Recently Declined'}
                              </h3>
                              <p
                                style={{
                                  fontSize: '0.84rem',
                                  color: '#51646E',
                                  lineHeight: 1.5,
                                  marginBottom: '0.75rem'
                                }}
                              >
                                Student <strong>{reOutreachModal.pseudonym}</strong> has declined{' '}
                                <strong>
                                  {reOutreachModal.declineCount || 1}{' '}
                                  {(reOutreachModal.declineCount || 1) === 1 ? 'invitation' : 'invitations'}
                                </strong>{' '}
                                with stated boundary:
                              </p>
                              <div
                                style={{
                                  background: 'transparent',
                                  border: '1px solid #CBD5E1',
                                  borderLeft: '3px solid #243E4C',
                                  borderRadius: '0.375rem',
                                  padding: '0.55rem 0.75rem',
                                  marginBottom: '0.85rem',
                                  fontSize: '0.82rem',
                                  color: '#182A34',
                                  fontStyle: 'italic'
                                }}
                              >
                                "{reOutreachModal.declineReason || reOutreachModal.message || 'Prefers to vent only'}"
                              </div>
                              <p
                                style={{
                                  fontSize: '0.82rem',
                                  color: '#51646E',
                                  lineHeight: 1.55,
                                  marginBottom: '1.2rem'
                                }}
                              >
                                {reOutreachModal.declineCount >= 2
                                  ? 'Repeated live chat invites risk outreach fatigue. Sending a one-way Asynchronous Care Package or reassigning a colleague is recommended unless acute safety requires direct contact.'
                                  : 'Sending repeated live chat requests may feel intrusive while the student is venting. You can send a one-way Care Package instead, or confirm re-invitation.'}
                              </p>
                              <div className="modal-btns" style={{ flexWrap: 'wrap' }}>
                                <button
                                  type="button"
                                  className="cancel"
                                  onClick={() =>
                                    setReOutreachModal({
                                      open: false,
                                      alertId: null,
                                      pseudonym: '',
                                      message: '',
                                      declineCount: 1,
                                      declineReason: '',
                                      severity: 'MODERATE'
                                    })
                                  }
                                >
                                  Outreach Recently Declined
                                  {reOutreachModal.declineCount >= 2
                                    ? `Repeatedly Declined (${reOutreachModal.declineCount}x)`
                                    : 'Outreach Recently Declined'}
                                </h3>
                                <p
                                  style={{
                                    fontSize: '0.84rem',
                                    color: '#51646E',
                                    lineHeight: 1.5,
                                    marginBottom: '0.75rem'
                            Cancel
                          </button>
                              <button
                                type="button"
                                className="cancel"
                                style={{ borderColor: '#182A34', color: '#182A34', fontWeight: 700 }}
                                onClick={() => {
                                  const targetId = reOutreachModal.alertId;
                                  const targetPseudo = reOutreachModal.pseudonym;
                                  const targetSev = reOutreachModal.severity || 'MODERATE';
                                  const targetCount = reOutreachModal.declineCount || 1;
                                  const targetReason = reOutreachModal.declineReason || 'Prefers to vent only';
                                  setReOutreachModal({
                                    open: false,
                                    alertId: null,
                                    pseudonym: '',
                                    message: '',
                                    declineCount: 1,
                                    declineReason: '',
                                    severity: 'MODERATE'
                                  });
                                  openAltCareModal(
                                    { alertId: targetId, pseudonym: targetPseudo },
                                    targetSev,
                                    targetCount,
                                    targetReason
                                  );
                                }}
                              >
                                Student <strong>{reOutreachModal.pseudonym}</strong> recently declined a counseling reach-out with note:
                                Student <strong>{reOutreachModal.pseudonym}</strong> has declined{' '}
                                <strong>
                                  {reOutreachModal.declineCount || 1}{' '}
                                  {(reOutreachModal.declineCount || 1) === 1 ? 'invitation' : 'invitations'}
                                </strong>{' '}
                                with stated boundary:
                              </p>
                              <div
                                style={{
                                  background: '#F8FAFC',
                                  border: '1px solid #E1E8EB',
                                  borderLeft: '3px solid #7E9F9D',
                                  borderRadius: '0.45rem',
                                  background: 'transparent',
                                  border: '1px solid #CBD5E1',
                                  borderLeft: '3px solid #243E4C',
                                  borderRadius: '0.375rem',
                                  padding: '0.55rem 0.75rem',
                                  marginBottom: '0.85rem',
                                  fontSize: '0.82rem',
                                  color: '#182A34',
                                  fontStyle: 'italic'
                                }}
                                Send Care Package Instead
                          </button>
                            <button
                              type="button"
                              className="confirm"
                              onClick={handleConfirmReOutreach}
                            >
                              "{reOutreachModal.message || 'Prefers to vent only'}"
                              "{reOutreachModal.declineReason || reOutreachModal.message || 'Prefers to vent only'}"
                          </div>
                          <p
                            style={{
                              fontSize: '0.82rem',
                              color: '#51646E',
                              lineHeight: 1.5,
                              marginBottom: '1.25rem'
                lineHeight: 1.55,
                              marginBottom: '1.2rem'
                            }}
                          >
                            Sending repeated invitations may feel intrusive or overwhelming to the student while they are venting. Are you sure you want to send another invitation, or keep monitoring?
                            {reOutreachModal.declineCount >= 2
                              ? 'Repeated live chat invites risk outreach fatigue. Sending a one-way Asynchronous Care Package or reassigning a colleague is recommended unless acute safety requires direct contact.'
                              : 'Sending repeated live chat requests may feel intrusive while the student is venting. You can send a one-way Care Package instead, or confirm re-invitation.'}
                          </p>
                          <div className="modal-btns">
                            <div className="modal-btns" style={{ flexWrap: 'wrap' }}>
                              <button
                                type="button"
                                className="cancel"
                                onClick={() => setReOutreachModal({ open: false, alertId: null, pseudonym: '', message: '' })}
                                onClick={() =>
                                  setReOutreachModal({
                                    open: false,
                                    alertId: null,
                                    pseudonym: '',
                                    message: '',
                                    declineCount: 1,
                                    declineReason: '',
                                    severity: 'MODERATE'
                                  })
                                }
                              >
                                Keep Monitoring
                                Cancel
                              </button>
                              <button
                                type="button"
                                className="cancel"
                                style={{ borderColor: '#182A34', color: '#182A34', fontWeight: 700 }}
                                onClick={() => {
                                  const targetId = reOutreachModal.alertId;
                                  const targetPseudo = reOutreachModal.pseudonym;
                                  const targetSev = reOutreachModal.severity || 'MODERATE';
                                  const targetCount = reOutreachModal.declineCount || 1;
                                  const targetReason = reOutreachModal.declineReason || 'Prefers to vent only';
                                  setReOutreachModal({
                                    open: false,
                                    alertId: null,
                                    pseudonym: '',
                                    message: '',
                                    declineCount: 1,
                                    declineReason: '',
                                    severity: 'MODERATE'
                                  });
                                  openAltCareModal(
                                    { alertId: targetId, pseudonym: targetPseudo },
                                    targetSev,
                                    targetCount,
                                    targetReason
                                  );
                                }}
                              >
                                Send Care Package Instead
                              </button>
                              <button
                                type="button"
                                className="confirm"
                                onClick={handleConfirmReOutreach}
                              >
                                Send Re-Invitation
                              </button>
                            </div>
                          </div>
                          Send Re-Invitation
                        </button>
                      </div>
                    )}
                  </div>
                </div>
                  )}

                {/* Alternative Care Pathway Modal (Counseling Staff) */}
                {altCareModal.open && (
                  <div className="modal-backdrop active" id="altCareModal">
                    <div className="modal-box alt-care-modal-box">
                      <div className="alt-care-modal-header">
                        <div>
                          <h3>Alternative Support Pathway</h3>
                          <p>
                            Student: <strong>{altCareModal.pseudonym}</strong> • Declined {altCareModal.declineCount}x ("{altCareModal.declineReason}")
                          </p>
                        </div>
                        <button
                          type="button"
                          className="alt-care-close-btn"
                          disabled={altCareModal.submitting}
                          onClick={closeAltCareModal}
                          aria-label="Close"
                        >
                          <i className="fas fa-xmark"></i>
                        </button>
                      </div>

                      <div className="alt-care-mode-tabs" role="tablist">
                        <button
                          type="button"
                          role="tab"
                          aria-selected={altCareModal.mode === 'CARE_PACKAGE'}
                          className={`alt-care-mode-tab ${altCareModal.mode === 'CARE_PACKAGE' ? 'active' : ''}`}
                          onClick={() => setAltCareModal((prev) => ({ ...prev, mode: 'CARE_PACKAGE' }))}
                        >
                          Async Care Package
                        </button>
                        <button
                          type="button"
                          role="tab"
                          aria-selected={altCareModal.mode === 'REASSIGN_COUNSELOR'}
                          className={`alt-care-mode-tab ${altCareModal.mode === 'REASSIGN_COUNSELOR' ? 'active' : ''}`}
                          onClick={() => setAltCareModal((prev) => ({ ...prev, mode: 'REASSIGN_COUNSELOR' }))}
                        >
                          Reassign Colleague
                        </button>
                        <button
                          type="button"
                          role="tab"
                          aria-selected={altCareModal.mode === 'PASSIVE_MONITORING'}
                          className={`alt-care-mode-tab ${altCareModal.mode === 'PASSIVE_MONITORING' ? 'active' : ''}`}
                          onClick={() => setAltCareModal((prev) => ({ ...prev, mode: 'PASSIVE_MONITORING' }))}
                        >
                          Passive Watch
                        </button>
                      </div>

                      {altCareModal.mode === 'CARE_PACKAGE' && (
                        <div className="alt-care-form">
                          <p className="alt-care-helper">
                            Sends a quiet, one-way self-guided support card to the student without opening a live chat room or requiring a reply.
                          </p>
                          <label className="alt-care-label" htmlFor="altCareExerciseSelect">
                            Recommended Calm-Down Kit Exercise
                          </label>
                          <select
                            id="altCareExerciseSelect"
                            className="alt-care-select"
                            value={altCareModal.exerciseCode}
                            onChange={(e) => setAltCareModal((prev) => ({ ...prev, exerciseCode: e.target.value }))}
                          >
                            {calmExercises.map((ex) => (
                              <option key={ex.exerciseCode} value={ex.exerciseCode}>
                                {ex.title}
                              </option>
                            ))}
                          </select>

                          <label className="alt-care-label" htmlFor="altCareNoteInput">
                            One-Way Reassurance Note (Zero Reply Pressure)
                          </label>
                          <textarea
                            id="altCareNoteInput"
                            rows={3}
                            value={altCareModal.careNote}
                            onChange={(e) => setAltCareModal((prev) => ({ ...prev, careNote: e.target.value }))}
                            placeholder="Write a brief, non-intrusive reassurance note..."
                          />

                          <label className="alt-care-label" htmlFor="altCareWalkInInput">
                            Offline / Campus Walk-In Option (Optional)
                          </label>
                          <input
                            id="altCareWalkInInput"
                            type="text"
                            className="alt-care-input"
                            value={altCareModal.walkInInfo}
                            onChange={(e) => setAltCareModal((prev) => ({ ...prev, walkInInfo: e.target.value }))}
                            placeholder="e.g. Guidance Office walk-in hours or drop-in details"
                          />
                        </div>
                      )}

                      {altCareModal.mode === 'REASSIGN_COUNSELOR' && (
                        <div className="alt-care-form">
                          <p className="alt-care-helper">
                            Transfers case ownership to another Counseling Staff member (Psychometrician, Psychologist, or Guidance Counselor) in case the student feels more comfortable with a different clinician.
                          </p>
                          <label className="alt-care-label" htmlFor="altCareColleagueSelect">
                            Assign to Counseling Staff Colleague
                          </label>
                          <select
                            id="altCareColleagueSelect"
                            className="alt-care-select"
                            value={altCareModal.targetUsername}
                            onChange={(e) => setAltCareModal((prev) => ({ ...prev, targetUsername: e.target.value }))}
                          >
                            <option value="">Select colleague...</option>
                            {colleagueList.map((col) => (
                              <option key={col.username} value={col.username}>
                                {col.fullName || col.username}
                                {col.username === username ? ' (You)' : ''}
                              </option>
                            ))}
                          </select>

                          <label className="alt-care-label" htmlFor="altCareHandoffInput">
                            Clinical Handoff Note
                          </label>
                          <textarea
                            id="altCareHandoffInput"
                            rows={3}
                            value={altCareModal.handoffNote}
                            onChange={(e) => setAltCareModal((prev) => ({ ...prev, handoffNote: e.target.value }))}
                            placeholder="Context for the receiving clinician..."
                          />

                          <label className="alt-care-checkbox-row">
                            <input
                              type="checkbox"
                              checked={altCareModal.sendGentleInvite}
                              onChange={(e) => setAltCareModal((prev) => ({ ...prev, sendGentleInvite: e.target.checked }))}
                            />
                            <span>Also send a fresh check-in invitation from the reassigned clinician</span>
                          </label>
                        </div>
                      )}

                      {altCareModal.mode === 'PASSIVE_MONITORING' && (
                        <div className="alt-care-form">
                          <p className="alt-care-helper">
                            Keeps this student visible inside Declined Outreach under passive observational safety watch without sending additional chat invitations.
                          </p>
                          <label className="alt-care-label" htmlFor="altCareWatchNotes">
                            Observational Monitoring Plan
                          </label>
                          <textarea
                            id="altCareWatchNotes"
                            rows={3}
                            value={altCareModal.watchNotes}
                            onChange={(e) => setAltCareModal((prev) => ({ ...prev, watchNotes: e.target.value }))}
                            placeholder="Document observational safety plan..."
                          />
                        </div>
                      )}

                      <div className="modal-btns">
                        <button
                          type="button"
                          className="cancel"
                          disabled={altCareModal.submitting}
                          onClick={closeAltCareModal}
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          className="confirm"
                          disabled={altCareModal.submitting}
                          onClick={handleSubmitAlternativeCare}
                        >
                          {altCareModal.submitting
                            ? 'Applying...'
                            : altCareModal.mode === 'CARE_PACKAGE'
                              ? 'Dispatch Care Package'
                              : altCareModal.mode === 'REASSIGN_COUNSELOR'
                                ? 'Confirm Reassignment'
                                : 'Save Monitoring Plan'}
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Conflict / In-Progress Notice Modal */}
                {conflictModal.open && (
                  <div className="modal-backdrop active" id="conflictModal">
                    <div className="modal-box" style={{ maxWidth: '440px' }}>
                      <div
                        style={{
                          width: '48px',
                          height: '48px',
                          borderRadius: '50%',
                          background: '#fef3c7',
                          width: 'auto',
                          height: 'auto',
                          background: 'transparent',
                          color: '#d97706',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: '1.4rem',
                          margin: '0 auto 0.75rem'
                fontSize: '1.5rem',
                          fontSize: '1.5rem',
                          margin: '0 auto 0.65rem'
                        }}
                      >
                        <i className="fas fa-user-lock"></i>
                      </div>
                      <h3
                        id="conflictModalTitle"
                        style={{
                          textAlign: 'center',
                          fontSize: '1.1rem',
                          color: '#182A34',
                          marginBottom: '0.5rem'
                        }}
                      >
                        {conflictModal.title}
                      </h3>
                      <div
                        style={{
                          fontSize: '0.85rem',
                          color: '#51646E',
                          lineHeight: 1.5,
                          textAlign: 'center',
                          marginBottom: '1.25rem'
                        }}
                        id="conflictModalMessage"
                        dangerouslySetInnerHTML={{ __html: conflictModal.message }}
                      />
                      <div className="modal-btns" style={{ justifyContent: 'center' }}>
                        <button
                          className="confirm"
                          style={{ background: '#243E4C', width: '100%' }}
                          onClick={() => setConflictModal({ open: false, title: '', message: '' })}
                        >
                          I Understand
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Delete Confirmation Modal */}
                {deleteModal.open && (
                  <div className="modal-backdrop active" id="deleteConfirmModal">
                    <div className="modal-box delete-modal-box">
                      <div className="delete-modal-icon">
                        <i className="fas fa-triangle-exclamation"></i>
                      </div>
                      <h3 style={{ margin: '0 0 0.5rem', color: '#182A34', fontSize: '1.15rem' }}>
                        Permanently Delete Case?
                      </h3>
                      <p className="delete-modal-desc">
                        Are you sure you want to permanently delete the case for <strong>{deleteModal.pseudonym}</strong>
                        {deleteModal.count > 1 ? ` (${deleteModal.count} posts in case)` : ''}?
                      </p>
                      <div className="delete-modal-warning">
                        <i className="fas fa-info-circle"></i>
                        <span>
                          This action cannot be undone. All clinical notes and alert records for this student case will be permanently removed from the database.
                        </span>
                      </div>
                      <div className="modal-btns">
                        <button
                          type="button"
                          className="cancel"
                          onClick={closeDeleteModal}
                          disabled={!!historyActionLoadingId}
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          className="confirm delete-confirm-btn"
                          onClick={handleConfirmDelete}
                          disabled={!!historyActionLoadingId}
                        >
                          {historyActionLoadingId?.startsWith('delete-') ? (
                            <><i className="fas fa-spinner fa-spin"></i> Deleting...</>
                          ) : (
                            <><i className="fas fa-trash-alt"></i> Delete Permanently</>
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Toast Notification */}
                {toastMsg && (
                  <div className="alert-toast">
                    {toastMsg}
                  </div>
                )}
              </div>
            );
          }
