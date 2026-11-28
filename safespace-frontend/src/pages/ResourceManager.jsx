import React, { useState, useEffect, useCallback, useRef } from 'react';
import { resourceManagerApi, calmDownApi } from '../services/api';
import { getLinkAttributes, resolveResourceLink } from '../utils/resourceUtils';
import '../styles/resources.css';

const CAT_LABELS = {
  HOTLINE: 'Hotline',
  CAMPUS: 'Campus Support',
  EXTERNAL_LINK: 'External Link',
  CHAT_SERVICE: 'Chat Service'
};

const MODALITY_LABELS = {
  BREATHING: 'Breathing',
  GROUNDING: 'Sensory Grounding',
  MUSCLE: 'Muscle Relaxation',
  JOURNAL: 'Reflective Journal',
  AFFIRMATION: 'Affirmation Prompts'
};

const EMOTION_OPTIONS = [
  'Sad', 'Angry', 'Anxious', 'Lonely', 'Frustrated', 'Neutral', 'Relieved', 'Happy'
];

function defaultStepsForModality(modality) {
  switch (modality) {
    case 'GROUNDING':
      return [
        { count: 5, sense: 'SEE', prompt: '5 things you can see', desc: 'Look around and notice five ordinary objects in view.', itemsText: '1. Something in front of you\n2. A surface nearby\n3. An object within reach\n4. A source of light\n5. One small detail' },
        { count: 4, sense: 'TOUCH', prompt: '4 things you can feel', desc: 'Notice four physical surfaces against your hands or posture.', itemsText: '1. Feet on the floor\n2. Fabric of your shirt\n3. Support of your chair\n4. Air temperature' },
        { count: 3, sense: 'HEAR', prompt: '3 sounds you can hear', desc: 'Pause quietly and identify three sounds near or far.', itemsText: '1. Ambient room sound\n2. Distant sound outside\n3. Your own breathing' }
      ];
    case 'MUSCLE':
      return [
        { target: 'Hands and Forearms', tenseSeconds: 5, releaseSeconds: 10, tenseTip: 'Clench both hands moderately without straining.', releaseTip: 'Open your hands completely and let tension leave your fingers.' },
        { target: 'Shoulders and Neck', tenseSeconds: 5, releaseSeconds: 10, tenseTip: 'Lift both shoulders gently toward your ears.', releaseTip: 'Drop your shoulders down and let them rest heavy.' }
      ];
    case 'JOURNAL':
      return [
        { prompt: 'One small moment or person that brought comfort today', placeholder: 'Write a brief private note...' },
        { prompt: 'Something ordinary you appreciated seeing, hearing, or tasting', placeholder: 'Even a quiet break counts...' },
        { prompt: 'One small effort you made today', placeholder: 'Showing up, resting, or asking for help...' }
      ];
    case 'AFFIRMATION':
      return [
        { quote: 'You do not have to resolve everything today. Taking the next manageable step is enough.', prompt: 'What is one manageable step you can take in the next hour?' },
        { quote: 'Rest is part of recovery, not a reward you have to earn first.', prompt: 'What kind of brief rest does your mind or body need right now?' }
      ];
    default:
      return [];
  }
}

function hydrateStepsForForm(modality, steps) {
  if (!Array.isArray(steps) || steps.length === 0) {
    return defaultStepsForModality(modality);
  }
  if (modality === 'GROUNDING') {
    return steps.map((s, idx) => ({
      count: s.count !== undefined ? Number(s.count) : Math.max(1, 5 - idx),
      sense: s.sense || 'SEE',
      prompt: s.prompt || '',
      desc: s.desc || s.instruction || '',
      itemsText: Array.isArray(s.items) ? s.items.join('\n') : (s.itemsText || '')
    }));
  }
  if (modality === 'MUSCLE') {
    return steps.map((s) => ({
      target: s.target || '',
      tenseSeconds: s.tenseSeconds !== undefined ? Number(s.tenseSeconds) : 5,
      releaseSeconds: s.releaseSeconds !== undefined ? Number(s.releaseSeconds) : 10,
      tenseTip: s.tenseTip || '',
      releaseTip: s.releaseTip || ''
    }));
  }
  if (modality === 'JOURNAL') {
    return steps.map((s) => ({
      prompt: s.prompt || '',
      placeholder: s.placeholder || ''
    }));
  }
  if (modality === 'AFFIRMATION') {
    return steps.map((s) => ({
      quote: s.quote || '',
      prompt: s.prompt || ''
    }));
  }
  return [];
}

function serializeStepsFromForm(modality, formSteps) {
  if (modality === 'BREATHING') return [];
  if (!Array.isArray(formSteps)) return [];

  if (modality === 'GROUNDING') {
    return formSteps
      .filter((s) => (s.prompt || '').trim() || (s.desc || '').trim())
      .map((s, idx) => {
        const count = Math.max(1, Math.min(10, parseInt(s.count, 10) || Math.max(1, 5 - idx)));
        const rawLines = (s.itemsText || '')
          .split('\n')
          .map((line) => line.trim())
          .filter(Boolean);
        const items = rawLines.length > 0
          ? rawLines
          : Array.from({ length: count }, (_, i) => `${i + 1}. Notice ${s.sense ? s.sense.toLowerCase() : 'detail'} #${i + 1}`);
        return {
          count,
          sense: (s.sense || 'SENSE').trim().toUpperCase(),
          prompt: (s.prompt || `${count} things you notice`).trim(),
          desc: (s.desc || '').trim(),
          items
        };
      });
  }

  if (modality === 'MUSCLE') {
    return formSteps
      .filter((s) => (s.target || '').trim())
      .map((s) => ({
        target: s.target.trim(),
        tenseSeconds: Math.max(2, Math.min(10, parseInt(s.tenseSeconds, 10) || 5)),
        releaseSeconds: Math.max(4, Math.min(20, parseInt(s.releaseSeconds, 10) || 10)),
        tenseTip: (s.tenseTip || '').trim(),
        releaseTip: (s.releaseTip || '').trim()
      }));
  }

  if (modality === 'JOURNAL') {
    return formSteps
      .filter((s) => (s.prompt || '').trim())
      .map((s) => ({
        prompt: s.prompt.trim(),
        placeholder: (s.placeholder || 'Write a brief private note...').trim()
      }));
  }

  if (modality === 'AFFIRMATION') {
    return formSteps
      .filter((s) => (s.quote || '').trim())
      .map((s) => ({
        quote: s.quote.trim(),
        prompt: (s.prompt || '').trim()
      }));
  }

  return [];
}

export default function ResourceManager() {
  // Primary Workspace: 'resources' | 'calmdown'
  const [workspace, setWorkspace] = useState('resources');

  // ── Support Resources State ──
  const [allResources, setAllResources] = useState([]);
  const [stats, setStats] = useState({ total: 0, hotlines: 0, campus: 0, crisisOnly: 0 });
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingResource, setEditingResource] = useState(null);
  const [formData, setFormData] = useState({
    title: '',
    description: '',
    link: '',
    category: 'HOTLINE',
    icon: '',
    emotionTags: '',
    minEnergy: 0,
    maxEnergy: 10,
    priority: 50,
    crisisOnly: false
  });

  // ── Calm-Down Kit Management State ──
  const [exercises, setExercises] = useState([]);
  const [kitStats, setKitStats] = useState(null);
  const [kitModalityFilter, setKitModalityFilter] = useState('ALL');
  const [kitStatusFilter, setKitStatusFilter] = useState('all');
  const [kitSearch, setKitSearch] = useState('');

  const [kitModalOpen, setKitModalOpen] = useState(false);
  const [editingExercise, setEditingExercise] = useState(null);
  const [kitForm, setKitForm] = useState({
    title: '',
    subtitle: '',
    rationale: '',
    modality: 'BREATHING',
    icon: '',
    selectedEmotions: [],
    minEnergy: 4,
    maxEnergy: 7,
    priority: 20,
    crisisSafe: false,
    inhaleSeconds: 4,
    holdSeconds: 4,
    exhaleSeconds: 4,
    holdAfterExhaleSeconds: 4,
    recommendedCycles: 4,
    allowSkipHold: true,
    steps: [],
    completionMessage: 'Well done taking a quiet moment for yourself.'
  });

  const [toastMsg, setToastMsg] = useState('');
  const isMountedRef = useRef(true);

  const showToast = (msg) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? '' : prev));
    }, 3200);
  };

  const loadAllResources = useCallback(async () => {
    try {
      const [resList, resStats] = await Promise.all([
        resourceManagerApi.getAll(),
        resourceManagerApi.getStats()
      ]);
      if (!isMountedRef.current) return;
      setAllResources(Array.isArray(resList) ? resList : []);
      setStats(resStats || { total: 0, hotlines: 0, campus: 0, crisisOnly: 0 });
    } catch (e) {
      console.warn('Resource load error:', e);
    }
  }, []);

  const loadAllCalmDown = useCallback(async () => {
    try {
      const [exList, exStats] = await Promise.all([
        calmDownApi.getAllForStaff(),
        calmDownApi.getStats()
      ]);
      if (!isMountedRef.current) return;
      setExercises(Array.isArray(exList) ? exList : []);
      setKitStats(exStats || null);
    } catch (e) {
      console.warn('Calm-Down load error:', e);
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    loadAllResources();
    loadAllCalmDown();
    return () => {
      isMountedRef.current = false;
    };
  }, [loadAllResources, loadAllCalmDown]);

  // ═══════════════════════════════════════════
  //  Support Resources Handlers
  // ═══════════════════════════════════════════

  const openCreateModal = () => {
    setEditingResource(null);
    setFormData({
      title: '',
      description: '',
      link: '',
      category: 'HOTLINE',
      icon: '',
      emotionTags: '',
      minEnergy: 0,
      maxEnergy: 10,
      priority: 50,
      crisisOnly: false
    });
    setModalOpen(true);
  };

  const openEditModal = (r) => {
    setEditingResource(r);
    setFormData({
      title: r.title || '',
      description: r.description || '',
      link: r.link || '',
      category: r.category || 'HOTLINE',
      icon: r.icon || '',
      emotionTags: r.emotionTags || '',
      minEnergy: r.minEnergy !== undefined ? r.minEnergy : 0,
      maxEnergy: r.maxEnergy !== undefined ? r.maxEnergy : 10,
      priority: r.priority !== undefined ? r.priority : 50,
      crisisOnly: Boolean(r.crisisOnly)
    });
    setModalOpen(true);
  };

  const closeModal = () => {
    setModalOpen(false);
    setEditingResource(null);
  };

  const handleSaveResource = async () => {
    const title = formData.title.trim();
    const link = formData.link.trim();
    if (!title || !link) {
      showToast('Title and link are required.');
      return;
    }

    const sanitizedLink = resolveResourceLink(link, formData.category);
    const payload = {
      title,
      description: formData.description.trim(),
      link: sanitizedLink,
      category: formData.category,
      icon: formData.icon.trim() || null,
      emotionTags: formData.emotionTags.trim() || null,
      minEnergy: parseInt(formData.minEnergy, 10) || 0,
      maxEnergy: parseInt(formData.maxEnergy, 10) || 10,
      priority: parseInt(formData.priority, 10) || 50,
      crisisOnly: formData.crisisOnly
    };

    try {
      if (editingResource && editingResource.id) {
        await resourceManagerApi.update(editingResource.id, payload);
        showToast('Resource updated.');
      } else {
        await resourceManagerApi.create(payload);
        showToast('Resource created.');
      }
      closeModal();
      loadAllResources();
    } catch (e) {
      showToast(e.message || 'Unable to save resource.');
    }
  };

  const handleToggleActive = async (id, activate) => {
    try {
      if (activate) {
        await resourceManagerApi.reactivate(id);
        showToast('Resource reactivated.');
      } else {
        await resourceManagerApi.deactivate(id);
        showToast('Resource deactivated.');
      }
      loadAllResources();
    } catch {
      showToast('Unable to update status.');
    }
  };

  const handleDeleteResource = async (id) => {
    if (!window.confirm('Permanently delete this resource? This action cannot be undone.')) return;
    try {
      await resourceManagerApi.deletePermanent(id);
      showToast('Resource deleted.');
      loadAllResources();
    } catch {
      showToast('Unable to delete resource.');
    }
  };

  // ═══════════════════════════════════════════
  //  Calm-Down Kit Intervention Handlers
  // ═══════════════════════════════════════════

  const openCreateKitModal = () => {
    setEditingExercise(null);
    setKitForm({
      title: '',
      subtitle: '',
      rationale: '',
      modality: 'BREATHING',
      icon: '',
      selectedEmotions: [],
      minEnergy: 4,
      maxEnergy: 7,
      priority: 20,
      crisisSafe: false,
      inhaleSeconds: 4,
      holdSeconds: 4,
      exhaleSeconds: 4,
      holdAfterExhaleSeconds: 4,
      recommendedCycles: 4,
      allowSkipHold: true,
      steps: [],
      completionMessage: 'Well done taking a quiet moment for yourself.'
    });
    setKitModalOpen(true);
  };

  const openEditKitModal = (ex) => {
    const selectedEmotions = (ex.emotionTags || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    setEditingExercise(ex);
    setKitForm({
      title: ex.title || '',
      subtitle: ex.subtitle || '',
      rationale: ex.rationale || '',
      modality: ex.modality || 'BREATHING',
      icon: ex.icon || '',
      selectedEmotions,
      minEnergy: ex.minEnergy !== undefined ? ex.minEnergy : 1,
      maxEnergy: ex.maxEnergy !== undefined ? ex.maxEnergy : 10,
      priority: ex.priority !== undefined ? ex.priority : 20,
      crisisSafe: Boolean(ex.crisisSafe),
      inhaleSeconds: ex.inhaleSeconds !== undefined && ex.inhaleSeconds !== null ? ex.inhaleSeconds : 4,
      holdSeconds: ex.holdSeconds !== undefined && ex.holdSeconds !== null ? ex.holdSeconds : 4,
      exhaleSeconds: ex.exhaleSeconds !== undefined && ex.exhaleSeconds !== null ? ex.exhaleSeconds : 4,
      holdAfterExhaleSeconds: ex.holdAfterExhaleSeconds !== undefined && ex.holdAfterExhaleSeconds !== null ? ex.holdAfterExhaleSeconds : 0,
      recommendedCycles: ex.recommendedCycles !== undefined && ex.recommendedCycles !== null ? ex.recommendedCycles : 4,
      allowSkipHold: ex.allowSkipHold !== false,
      steps: hydrateStepsForForm(ex.modality || 'BREATHING', ex.steps),
      completionMessage: ex.completionMessage || 'Well done taking a quiet moment for yourself.'
    });
    setKitModalOpen(true);
  };

  const closeKitModal = () => {
    setKitModalOpen(false);
    setEditingExercise(null);
  };

  const handleModalityChange = (newModality) => {
    setKitForm((prev) => ({
      ...prev,
      modality: newModality,
      steps: newModality === 'BREATHING' ? [] : defaultStepsForModality(newModality)
    }));
  };

  const toggleKitEmotion = (emotion) => {
    setKitForm((prev) => {
      const exists = prev.selectedEmotions.includes(emotion);
      return {
        ...prev,
        selectedEmotions: exists
          ? prev.selectedEmotions.filter((e) => e !== emotion)
          : [...prev.selectedEmotions, emotion]
      };
    });
  };

  const updateKitStep = (index, field, value) => {
    setKitForm((prev) => {
      const next = [...prev.steps];
      next[index] = { ...next[index], [field]: value };
      return { ...prev, steps: next };
    });
  };

  const addKitStep = () => {
    setKitForm((prev) => {
      const mod = prev.modality;
      let blank = {};
      if (mod === 'GROUNDING') blank = { count: 1, sense: 'SEE', prompt: '', desc: '', itemsText: '' };
      else if (mod === 'MUSCLE') blank = { target: '', tenseSeconds: 5, releaseSeconds: 10, tenseTip: '', releaseTip: '' };
      else if (mod === 'JOURNAL') blank = { prompt: '', placeholder: 'Write a brief private note...' };
      else if (mod === 'AFFIRMATION') blank = { quote: '', prompt: '' };
      return { ...prev, steps: [...prev.steps, blank] };
    });
  };

  const removeKitStep = (index) => {
    setKitForm((prev) => ({
      ...prev,
      steps: prev.steps.filter((_, idx) => idx !== index)
    }));
  };

  const handleSaveExercise = async () => {
    const title = kitForm.title.trim();
    if (!title) {
      showToast('Intervention title is required.');
      return;
    }

    const minEnergy = Math.max(1, Math.min(10, parseInt(kitForm.minEnergy, 10) || 1));
    const maxEnergy = Math.max(1, Math.min(10, parseInt(kitForm.maxEnergy, 10) || 10));
    if (minEnergy > maxEnergy) {
      showToast('Minimum intensity cannot exceed maximum intensity.');
      return;
    }

    const serializedSteps = serializeStepsFromForm(kitForm.modality, kitForm.steps);
    if (kitForm.modality !== 'BREATHING' && serializedSteps.length === 0) {
      showToast('Add at least one guided step or prompt.');
      return;
    }

    const payload = {
      title,
      subtitle: kitForm.subtitle.trim(),
      rationale: kitForm.rationale.trim(),
      modality: kitForm.modality,
      icon: kitForm.icon.trim() || null,
      emotionTags: kitForm.selectedEmotions.join(','),
      minEnergy,
      maxEnergy,
      priority: Math.max(1, Math.min(999, parseInt(kitForm.priority, 10) || 20)),
      crisisSafe: Boolean(kitForm.crisisSafe),
      inhaleSeconds: parseInt(kitForm.inhaleSeconds, 10) || 4,
      holdSeconds: parseInt(kitForm.holdSeconds, 10) >= 0 ? parseInt(kitForm.holdSeconds, 10) : 4,
      exhaleSeconds: parseInt(kitForm.exhaleSeconds, 10) || 4,
      holdAfterExhaleSeconds: parseInt(kitForm.holdAfterExhaleSeconds, 10) >= 0 ? parseInt(kitForm.holdAfterExhaleSeconds, 10) : 0,
      recommendedCycles: parseInt(kitForm.recommendedCycles, 10) || 4,
      allowSkipHold: Boolean(kitForm.allowSkipHold),
      steps: serializedSteps,
      completionMessage: kitForm.completionMessage.trim()
    };

    try {
      if (editingExercise && editingExercise.id) {
        await calmDownApi.updateExercise(editingExercise.id, payload);
        showToast('Calm-Down intervention updated.');
      } else {
        await calmDownApi.createExercise(payload);
        showToast('Calm-Down intervention created.');
      }
      closeKitModal();
      loadAllCalmDown();
    } catch (e) {
      showToast(e.message || 'Unable to save intervention.');
    }
  };

  const handleToggleExercise = async (ex) => {
    try {
      await calmDownApi.toggleExercise(ex.id, !ex.active);
      showToast(ex.active ? 'Intervention deactivated.' : 'Intervention reactivated.');
      loadAllCalmDown();
    } catch (e) {
      showToast(e.message || 'Action blocked by clinical guardrail.');
    }
  };

  const handleDeleteExercise = async (ex) => {
    if (!window.confirm(`Permanently delete "${ex.title}"? This action cannot be undone.`)) return;
    try {
      await calmDownApi.deleteExercise(ex.id);
      showToast('Intervention deleted.');
      loadAllCalmDown();
    } catch (e) {
      showToast(e.message || 'Delete blocked by clinical guardrail.');
    }
  };

  // ═══════════════════════════════════════════
  //  Filtered Collections & Render Helpers
  // ═══════════════════════════════════════════

  const filteredResources = allResources
    .filter((r) => {
      if (selectedCategory !== 'ALL' && r.category !== selectedCategory) return false;
      if (statusFilter === 'active' && !r.active) return false;
      if (statusFilter === 'inactive' && r.active) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchTitle = (r.title || '').toLowerCase().includes(q);
        const matchDesc = (r.description || '').toLowerCase().includes(q);
        const matchLink = (r.link || '').toLowerCase().includes(q);
        const matchCategory = (CAT_LABELS[r.category] || r.category || '').toLowerCase().includes(q);
        if (!matchTitle && !matchDesc && !matchLink && !matchCategory) return false;
      }
      return true;
    })
    .sort((a, b) => {
      const aIsCrisis = Boolean(a.crisisOnly || (a.title && a.title.toLowerCase().includes('crisis text line')));
      const bIsCrisis = Boolean(b.crisisOnly || (b.title && b.title.toLowerCase().includes('crisis text line')));
      if (aIsCrisis && !bIsCrisis) return -1;
      if (!aIsCrisis && bIsCrisis) return 1;
      const pA = a.priority !== undefined && a.priority !== null ? a.priority : 999;
      const pB = b.priority !== undefined && b.priority !== null ? b.priority : 999;
      if (pA !== pB) return pA - pB;
      return (a.title || '').localeCompare(b.title || '');
    });

  const activeCrisisSafeCount = exercises.filter((e) => e.active && e.crisisSafe).length;

  const filteredExercises = exercises.filter((ex) => {
    if (kitModalityFilter !== 'ALL' && ex.modality !== kitModalityFilter) return false;
    if (kitStatusFilter === 'active' && !ex.active) return false;
    if (kitStatusFilter === 'inactive' && ex.active) return false;
    if (kitSearch.trim()) {
      const q = kitSearch.toLowerCase().trim();
      const inTitle = (ex.title || '').toLowerCase().includes(q);
      const inSub = (ex.subtitle || '').toLowerCase().includes(q);
      const inEmotions = (ex.emotionTags || '').toLowerCase().includes(q);
      const inModality = (MODALITY_LABELS[ex.modality] || ex.modality || '').toLowerCase().includes(q);
      if (!inTitle && !inSub && !inEmotions && !inModality) return false;
    }
    return true;
  });

  const categoryTabs = [
    { id: 'ALL', label: 'All Resources', count: allResources.length },
    { id: 'HOTLINE', label: 'Hotlines', count: allResources.filter((r) => r.category === 'HOTLINE').length },
    { id: 'CAMPUS', label: 'Campus Support', count: allResources.filter((r) => r.category === 'CAMPUS').length },
    { id: 'EXTERNAL_LINK', label: 'External Links', count: allResources.filter((r) => r.category === 'EXTERNAL_LINK').length },
    { id: 'CHAT_SERVICE', label: 'Chat Services', count: allResources.filter((r) => r.category === 'CHAT_SERVICE').length }
  ];

  const modalityTabs = [
    { id: 'ALL', label: 'All Interventions', count: exercises.length },
    { id: 'BREATHING', label: 'Breathing', count: exercises.filter((e) => e.modality === 'BREATHING').length },
    { id: 'GROUNDING', label: 'Grounding', count: exercises.filter((e) => e.modality === 'GROUNDING').length },
    { id: 'MUSCLE', label: 'Muscle Relaxation', count: exercises.filter((e) => e.modality === 'MUSCLE').length },
    { id: 'JOURNAL', label: 'Reflective Journal', count: exercises.filter((e) => e.modality === 'JOURNAL').length },
    { id: 'AFFIRMATION', label: 'Affirmations', count: exercises.filter((e) => e.modality === 'AFFIRMATION').length }
  ];

  const renderResourceCard = (r) => {
    const linkAttrs = getLinkAttributes(r.link, r.category);
    const isTel = linkAttrs.isTel;
    const isSms = linkAttrs.isSms;
    const linkIcon = isTel ? 'fa-phone' : isSms ? 'fa-comment' : 'fa-arrow-up-right-from-square';
    const linkDisplay = (r.link || '').length > 42 ? (r.link || '').substring(0, 42) + '...' : r.link;
    const defaultIcon = isTel ? 'fas fa-phone' : isSms ? 'fas fa-comment' : r.category === 'CAMPUS' ? 'fas fa-building-columns' : 'fas fa-link';
    const iconClass = r.icon || defaultIcon;

    return (
      <div key={r.id} className={`res-card ${r.active ? '' : 'inactive'}`} data-id={r.id}>
        <div className="res-card-top">
          <div className="res-icon">
            <i className={iconClass}></i>
          </div>
          <div className="res-card-info">
            <div className="res-card-title-row">
              <h3 className="res-card-title">{r.title}</h3>
              <div className="res-card-badges">
                {r.crisisOnly && <span className="crisis-badge">Crisis</span>}
                {!r.active && <span className="inactive-badge">Inactive</span>}
              </div>
            </div>
            <p className="res-card-desc">{r.description || 'No description provided.'}</p>
          </div>
        </div>

        <div className="res-card-meta">
          <a
            className="res-card-link"
            href={linkAttrs.href}
            target={linkAttrs.target}
            rel={linkAttrs.rel}
            title={linkAttrs.href}
            onClick={(e) => {
              if (!linkAttrs.href || linkAttrs.href === '#') e.preventDefault();
            }}
          >
            <i className={`fas ${linkIcon}`}></i>
            <span>{linkDisplay}</span>
          </a>
          <span className="res-cat-badge">
            {CAT_LABELS[r.category] || r.category} · Intensity {r.minEnergy ?? 0}–{r.maxEnergy ?? 10}
          </span>
        </div>

        <div className="res-card-actions">
          <button type="button" className="btn-res" onClick={() => openEditModal(r)}>
            <i className="fas fa-pen"></i> <span>Edit</span>
          </button>
          {r.active ? (
            <button type="button" className="btn-res" onClick={() => handleToggleActive(r.id, false)}>
              <i className="fas fa-eye-slash"></i> <span>Deactivate</span>
            </button>
          ) : (
            <button type="button" className="btn-res" onClick={() => handleToggleActive(r.id, true)}>
              <i className="fas fa-eye"></i> <span>Reactivate</span>
            </button>
          )}
          <button
            type="button"
            className="btn-res btn-delete"
            onClick={() => handleDeleteResource(r.id)}
            title="Delete permanently"
          >
            <i className="fas fa-trash-alt"></i>
          </button>
        </div>
      </div>
    );
  };

  const renderExerciseCard = (ex) => {
    const isProtectedLastCrisis = ex.active && ex.crisisSafe && activeCrisisSafeCount <= 1;
    const emotionsText = ex.emotionTags
      ? ex.emotionTags.split(',').filter(Boolean).join(', ')
      : 'All emotions';

    const structureSpec = ex.modality === 'BREATHING'
      ? `${ex.inhaleSeconds}s in / ${ex.holdSeconds}s hold / ${ex.exhaleSeconds}s out${ex.holdAfterExhaleSeconds ? ` / ${ex.holdAfterExhaleSeconds}s rest` : ''} · ${ex.recommendedCycles} cycles`
      : `${Array.isArray(ex.steps) ? ex.steps.length : 0} guided ${ex.modality === 'JOURNAL' || ex.modality === 'AFFIRMATION' ? 'prompts' : 'steps'}`;

    return (
      <div key={ex.id} className={`res-card ${ex.active ? '' : 'inactive'}`}>
        <div className="res-card-top">
          <div className="res-icon">
            <i className={ex.icon || 'fas fa-spa'}></i>
          </div>
          <div className="res-card-info">
            <div className="res-card-title-row">
              <h3 className="res-card-title">{ex.title}</h3>
              <div className="res-card-badges">
                {ex.crisisSafe && <span className="crisis-badge">Crisis-Safe</span>}
                {!ex.active && <span className="inactive-badge">Inactive</span>}
              </div>
            </div>
            <p className="res-card-desc">{ex.subtitle || 'Guided self-regulation exercise.'}</p>
          </div>
        </div>

        <div className="cdk-staff-spec">
          <div className="cdk-staff-spec-line">
            <span>{MODALITY_LABELS[ex.modality] || ex.modality}</span>
            <span className="cdk-dot">·</span>
            <span>Intensity {ex.minEnergy}–{ex.maxEnergy}</span>
            <span className="cdk-dot">·</span>
            <span>Priority {ex.priority}</span>
          </div>
          <div className="cdk-staff-spec-line muted">
            <span>{structureSpec}</span>
            <span className="cdk-dot">·</span>
            <span>Target: {emotionsText}</span>
          </div>
        </div>

        <div className="res-card-actions">
          <button type="button" className="btn-res" onClick={() => openEditKitModal(ex)}>
            <i className="fas fa-pen"></i> <span>Edit</span>
          </button>
          <button
            type="button"
            className="btn-res"
            disabled={isProtectedLastCrisis}
            title={isProtectedLastCrisis ? 'At least one crisis-safe exercise must remain active' : ''}
            onClick={() => handleToggleExercise(ex)}
          >
            <i className={`fas ${ex.active ? 'fa-eye-slash' : 'fa-eye'}`}></i>
            <span>{ex.active ? 'Deactivate' : 'Reactivate'}</span>
          </button>
          <button
            type="button"
            className="btn-res btn-delete"
            disabled={isProtectedLastCrisis}
            title={isProtectedLastCrisis ? 'Cannot delete the last active crisis-safe exercise' : 'Delete permanently'}
            onClick={() => handleDeleteExercise(ex)}
          >
            <i className="fas fa-trash-alt"></i>
          </button>
        </div>
      </div>
    );
  };

  const betterFeedbackPercent = kitStats?.feedbackDistribution?.find((f) => f.rating === 'better')?.percent;

  return (
    <div className="res-layout">
      {/* Header */}
      <header className="res-header">
        <div className="res-header-inner">
          <div className="res-header-left">
            <div className="res-header-icon">
              <i className="fas fa-hand-holding-heart"></i>
            </div>
            <div>
              <h1>Clinical Support &amp; Calm-Down Curation</h1>
              <p>Curate trauma-informed campus resources and dynamic self-regulation interventions</p>
            </div>
          </div>

          {workspace === 'resources' ? (
            <div className="res-stats" id="resStats">
              <div className="res-stat">
                <span className="stat-num">{stats.total || 0}</span>
                <span>Resources</span>
              </div>
              <div className="res-stat">
                <span className="stat-num">{stats.hotlines || 0}</span>
                <span>Hotlines</span>
              </div>
              <div className="res-stat">
                <span className="stat-num">{stats.campus || 0}</span>
                <span>Campus</span>
              </div>
              <div className="res-stat">
                <span className="stat-num">{stats.crisisOnly || 0}</span>
                <span>Crisis</span>
              </div>
            </div>
          ) : (
            <div className="res-stats" id="kitStats">
              <div className="res-stat">
                <span className="stat-num">{exercises.filter((e) => e.active).length}</span>
                <span>Active Kits</span>
              </div>
              <div className="res-stat">
                <span className="stat-num">{kitStats?.totalPrescriptions || 0}</span>
                <span>Sessions</span>
              </div>
              <div className="res-stat">
                <span className="stat-num">{kitStats?.completionRate ? `${kitStats.completionRate}%` : '0%'}</span>
                <span>Completed</span>
              </div>
              <div className="res-stat">
                <span className="stat-num">{betterFeedbackPercent !== undefined ? `${betterFeedbackPercent}%` : '0%'}</span>
                <span>Felt Steadier</span>
              </div>
            </div>
          )}
        </div>
      </header>

      {/* Primary Workspace Switcher */}
      <div className="res-workspace-bar" role="navigation" aria-label="Clinical curation sections">
        <div className="res-workspace-inner">
          <button
            type="button"
            className={`res-workspace-btn ${workspace === 'resources' ? 'active' : ''}`}
            onClick={() => setWorkspace('resources')}
          >
            <i className="fas fa-phone-volume"></i>
            <span>Support Resources ({allResources.length})</span>
          </button>
          <button
            type="button"
            className={`res-workspace-btn ${workspace === 'calmdown' ? 'active' : ''}`}
            onClick={() => setWorkspace('calmdown')}
          >
            <i className="fas fa-spa"></i>
            <span>Calm-Down Kit Interventions ({exercises.length})</span>
          </button>
        </div>
      </div>

      {/* Sub-category Tabs */}
      {workspace === 'resources' ? (
        <div className="res-tabs" id="resTabs" role="tablist">
          {categoryTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={selectedCategory === tab.id}
              className={`res-tab ${selectedCategory === tab.id ? 'active' : ''}`}
              onClick={() => setSelectedCategory(tab.id)}
            >
              <span>{tab.label}</span>
              <span className="tab-badge">({tab.count})</span>
            </button>
          ))}
        </div>
      ) : (
        <div className="res-tabs" id="kitTabs" role="tablist">
          {modalityTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={kitModalityFilter === tab.id}
              className={`res-tab ${kitModalityFilter === tab.id ? 'active' : ''}`}
              onClick={() => setKitModalityFilter(tab.id)}
            >
              <span>{tab.label}</span>
              <span className="tab-badge">({tab.count})</span>
            </button>
          ))}
        </div>
      )}

      {/* Main Content */}
      <div className="res-content">
        {workspace === 'resources' ? (
          <>
            <div className="res-toolbar">
              <div className="res-toolbar-left">
                <div className="res-search">
                  <i className="fas fa-search"></i>
                  <input
                    type="text"
                    id="searchInput"
                    placeholder="Search resources by title, description, or link..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                </div>
                <select
                  className="status-filter-select"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  title="Filter by status"
                >
                  <option value="all">All Statuses</option>
                  <option value="active">Active Only</option>
                  <option value="inactive">Inactive Only</option>
                </select>
              </div>

              <button
                type="button"
                className="btn-add-resource"
                id="btnAddResource"
                onClick={openCreateModal}
              >
                <i className="fas fa-plus"></i> Add Resource
              </button>
            </div>

            <div className="res-grid" id="resourceGrid">
              {filteredResources.length === 0 ? (
                <div className="res-empty">
                  <i className="fas fa-folder-open"></i>
                  <h3>No resources found</h3>
                  <p>
                    {searchQuery
                      ? 'No matching resources for your search query.'
                      : 'No resources in this category yet. Select "+ Add Resource" to create one.'}
                  </p>
                </div>
              ) : (
                filteredResources.map((r) => renderResourceCard(r))
              )}
            </div>
          </>
        ) : (
          <>
            <div className="cdk-ethics-note">
              Clinical governance: exercises configured here dynamically populate student post-submission prescriptions and the Calm-Down Kit tab. Breathing timers enforce physiological safety bounds (2–12s), at least one crisis-safe stabilization exercise remains active at all times, and student journal reflections remain strictly private to the student.
            </div>

            <div className="res-toolbar">
              <div className="res-toolbar-left">
                <div className="res-search">
                  <i className="fas fa-search"></i>
                  <input
                    type="text"
                    placeholder="Search interventions by title, modality, or target emotion..."
                    value={kitSearch}
                    onChange={(e) => setKitSearch(e.target.value)}
                  />
                </div>
                <select
                  className="status-filter-select"
                  value={kitStatusFilter}
                  onChange={(e) => setKitStatusFilter(e.target.value)}
                  title="Filter interventions by status"
                >
                  <option value="all">All Statuses</option>
                  <option value="active">Active Only</option>
                  <option value="inactive">Inactive Only</option>
                </select>
              </div>

              <button
                type="button"
                className="btn-add-resource"
                onClick={openCreateKitModal}
              >
                <i className="fas fa-plus"></i> New Intervention
              </button>
            </div>

            <div className="res-grid" id="calmDownGrid">
              {filteredExercises.length === 0 ? (
                <div className="res-empty">
                  <i className="fas fa-spa"></i>
                  <h3>No interventions match</h3>
                  <p>Adjust your search filter or select "+ New Intervention" to author a guided exercise.</p>
                </div>
              ) : (
                filteredExercises.map((ex) => renderExerciseCard(ex))
              )}
            </div>
          </>
        )}
      </div>

      {/* ═══════════════════════════════════════════════════════════ */}
      {/* Add / Edit Support Resource Modal */}
      {/* ═══════════════════════════════════════════════════════════ */}
      {modalOpen && (
        <div className="res-modal-overlay" onClick={closeModal}>
          <div
            className="res-modal"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="modalTitle"
          >
            <div className="res-modal-header">
              <h3>
                <i className="fas fa-hand-holding-heart"></i>{' '}
                <span id="modalTitle">
                  {editingResource ? 'Edit Resource' : 'Add Resource'}
                </span>
              </h3>
              <button type="button" className="res-modal-close" onClick={closeModal} title="Close">
                <i className="fas fa-xmark"></i>
              </button>
            </div>
            <div className="res-modal-body">
              <form id="resourceForm" onSubmit={(e) => e.preventDefault()}>
                <div className="form-row">
                  <label htmlFor="fTitle">Title *</label>
                  <input
                    type="text"
                    id="fTitle"
                    placeholder="e.g., National Crisis Hotline"
                    required
                    value={formData.title}
                    onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                  />
                </div>

                <div className="form-row">
                  <label htmlFor="fDescription">Description</label>
                  <textarea
                    id="fDescription"
                    placeholder="Brief supportive description of this wellness service..."
                    rows="3"
                    value={formData.description}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  ></textarea>
                </div>

                <div className="form-row">
                  <label htmlFor="fLink">Contact / Access Link *</label>
                  <input
                    type="text"
                    id="fLink"
                    placeholder="e.g., tel:1553, sms:741741, or https://..."
                    required
                    value={formData.link}
                    onChange={(e) => setFormData({ ...formData, link: e.target.value })}
                  />
                  <div className="hint">
                    Use <code>tel:</code> for hotlines, <code>sms:</code> for text services, or <code>https://</code> for websites.
                  </div>
                </div>

                <div className="form-row-inline">
                  <div className="form-row">
                    <label htmlFor="fCategory">Category *</label>
                    <select
                      id="fCategory"
                      required
                      value={formData.category}
                      onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                    >
                      <option value="HOTLINE">Hotline</option>
                      <option value="CAMPUS">Campus Support</option>
                      <option value="EXTERNAL_LINK">External Link</option>
                      <option value="CHAT_SERVICE">Chat Service</option>
                    </select>
                  </div>
                  <div className="form-row">
                    <label htmlFor="fIcon">FontAwesome Icon Class</label>
                    <input
                      type="text"
                      id="fIcon"
                      placeholder="e.g. fas fa-phone"
                      value={formData.icon}
                      onChange={(e) => setFormData({ ...formData, icon: e.target.value })}
                    />
                  </div>
                </div>

                <div className="form-row">
                  <label htmlFor="fEmotionTags">Emotion Tags</label>
                  <input
                    type="text"
                    id="fEmotionTags"
                    placeholder="e.g., Sad, Anxious, Lonely (comma-separated)"
                    value={formData.emotionTags}
                    onChange={(e) => setFormData({ ...formData, emotionTags: e.target.value })}
                  />
                  <div className="hint">Leave empty to match all student emotions.</div>
                </div>

                <div className="form-row-inline">
                  <div className="form-row">
                    <label htmlFor="fMinEnergy">Min Energy Score (0–10)</label>
                    <input
                      type="number"
                      id="fMinEnergy"
                      min="0"
                      max="10"
                      value={formData.minEnergy}
                      onChange={(e) => setFormData({ ...formData, minEnergy: e.target.value })}
                    />
                  </div>
                  <div className="form-row">
                    <label htmlFor="fMaxEnergy">Max Energy Score (0–10)</label>
                    <input
                      type="number"
                      id="fMaxEnergy"
                      min="0"
                      max="10"
                      value={formData.maxEnergy}
                      onChange={(e) => setFormData({ ...formData, maxEnergy: e.target.value })}
                    />
                  </div>
                </div>

                <div className="form-row-inline">
                  <div className="form-row">
                    <label htmlFor="fPriority">Display Priority</label>
                    <input
                      type="number"
                      id="fPriority"
                      min="0"
                      max="999"
                      value={formData.priority}
                      onChange={(e) => setFormData({ ...formData, priority: e.target.value })}
                    />
                    <div className="hint">Lower number = prioritized in recommendation queues.</div>
                  </div>
                  <div className="form-row" style={{ display: 'flex', alignItems: 'center' }}>
                    <div className="checkbox-wrap" style={{ marginTop: '1.25rem' }}>
                      <input
                        type="checkbox"
                        id="fCrisisOnly"
                        checked={formData.crisisOnly}
                        onChange={(e) => setFormData({ ...formData, crisisOnly: e.target.checked })}
                      />
                      <label htmlFor="fCrisisOnly">Crisis intervention only</label>
                    </div>
                  </div>
                </div>
              </form>
            </div>
            <div className="res-modal-footer">
              <button type="button" className="btn-res" onClick={closeModal}>
                Cancel
              </button>
              <button
                type="button"
                className="btn-res primary"
                id="btnSaveResource"
                onClick={handleSaveResource}
              >
                <i className="fas fa-check"></i> Save Resource
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════ */}
      {/* Add / Edit Calm-Down Kit Intervention Modal */}
      {/* ═══════════════════════════════════════════════════════════ */}
      {kitModalOpen && (
        <div className="res-modal-overlay" onClick={closeKitModal}>
          <div
            className="res-modal res-modal-wide"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="kitEditorTitle"
          >
            <div className="res-modal-header">
              <h3>
                <i className="fas fa-spa"></i>{' '}
                <span id="kitEditorTitle">
                  {editingExercise ? 'Edit Calm-Down Intervention' : 'New Calm-Down Intervention'}
                </span>
              </h3>
              <button type="button" className="res-modal-close" onClick={closeKitModal} title="Close">
                <i className="fas fa-xmark"></i>
              </button>
            </div>

            <div className="res-modal-body">
              <form onSubmit={(e) => e.preventDefault()}>
                <div className="form-row-inline">
                  <div className="form-row">
                    <label htmlFor="kTitle">Intervention Title *</label>
                    <input
                      type="text"
                      id="kTitle"
                      placeholder="e.g., Grounded Bisaya/Tagalog Breathing"
                      value={kitForm.title}
                      onChange={(e) => setKitForm({ ...kitForm, title: e.target.value })}
                    />
                  </div>
                  <div className="form-row">
                    <label htmlFor="kModality">Modality *</label>
                    <select
                      id="kModality"
                      value={kitForm.modality}
                      onChange={(e) => handleModalityChange(e.target.value)}
                    >
                      <option value="BREATHING">Breathing Pacer</option>
                      <option value="GROUNDING">Sensory Grounding</option>
                      <option value="MUSCLE">Muscle Relaxation</option>
                      <option value="JOURNAL">Reflective Journal</option>
                      <option value="AFFIRMATION">Affirmation Prompts</option>
                    </select>
                  </div>
                </div>

                <div className="form-row">
                  <label htmlFor="kSubtitle">Short Student Subtitle</label>
                  <input
                    type="text"
                    id="kSubtitle"
                    placeholder="Concise one-line description shown on the exercise card..."
                    value={kitForm.subtitle}
                    onChange={(e) => setKitForm({ ...kitForm, subtitle: e.target.value })}
                  />
                </div>

                <div className="form-row">
                  <label htmlFor="kRationale">Trauma-Informed Rationale (Non-Diagnostic)</label>
                  <textarea
                    id="kRationale"
                    rows="2"
                    placeholder="Supportive explanation shown when this exercise is recommended after a post..."
                    value={kitForm.rationale}
                    onChange={(e) => setKitForm({ ...kitForm, rationale: e.target.value })}
                  ></textarea>
                </div>

                <div className="form-row">
                  <label>Target Student Emotions (leave unselected to match all emotions)</label>
                  <div className="cdk-emotion-selector">
                    {EMOTION_OPTIONS.map((em) => {
                      const active = kitForm.selectedEmotions.includes(em);
                      return (
                        <button
                          key={em}
                          type="button"
                          className={`cdk-emotion-btn ${active ? 'active' : ''}`}
                          onClick={() => toggleKitEmotion(em)}
                        >
                          {em}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="form-row-inline">
                  <div className="form-row">
                    <label htmlFor="kMinEnergy">Min Intensity (1–10)</label>
                    <input
                      type="number"
                      id="kMinEnergy"
                      min="1"
                      max="10"
                      value={kitForm.minEnergy}
                      onChange={(e) => setKitForm({ ...kitForm, minEnergy: e.target.value })}
                    />
                  </div>
                  <div className="form-row">
                    <label htmlFor="kMaxEnergy">Max Intensity (1–10)</label>
                    <input
                      type="number"
                      id="kMaxEnergy"
                      min="1"
                      max="10"
                      value={kitForm.maxEnergy}
                      onChange={(e) => setKitForm({ ...kitForm, maxEnergy: e.target.value })}
                    />
                  </div>
                  <div className="form-row">
                    <label htmlFor="kPriority">Priority (1–999)</label>
                    <input
                      type="number"
                      id="kPriority"
                      min="1"
                      max="999"
                      value={kitForm.priority}
                      onChange={(e) => setKitForm({ ...kitForm, priority: e.target.value })}
                    />
                  </div>
                </div>

                <div className="form-row">
                  <div className="checkbox-wrap">
                    <input
                      type="checkbox"
                      id="kCrisisSafe"
                      checked={kitForm.crisisSafe}
                      onChange={(e) => setKitForm({ ...kitForm, crisisSafe: e.target.checked })}
                    />
                    <label htmlFor="kCrisisSafe">
                      Approved for high-intensity (8–10) and crisis keyword stabilization
                    </label>
                  </div>
                  <div className="hint">
                    Clinical safeguard: only approve trauma-safe sensory grounding or gentle exhale-focused exercises for acute distress.
                  </div>
                </div>

                {/* Modality-Specific Configuration */}
                {kitForm.modality === 'BREATHING' ? (
                  <div className="cdk-builder-section">
                    <div className="cdk-builder-header">
                      <h4>Breathing Cadence (Physiological Safety Bounds: 2–12s)</h4>
                    </div>
                    <div className="form-row-inline">
                      <div className="form-row">
                        <label htmlFor="kInhale">Inhale (2–10s)</label>
                        <input
                          type="number"
                          id="kInhale"
                          min="2"
                          max="10"
                          value={kitForm.inhaleSeconds}
                          onChange={(e) => setKitForm({ ...kitForm, inhaleSeconds: e.target.value })}
                        />
                      </div>
                      <div className="form-row">
                        <label htmlFor="kHold">Hold (0–10s)</label>
                        <input
                          type="number"
                          id="kHold"
                          min="0"
                          max="10"
                          value={kitForm.holdSeconds}
                          onChange={(e) => setKitForm({ ...kitForm, holdSeconds: e.target.value })}
                        />
                      </div>
                      <div className="form-row">
                        <label htmlFor="kExhale">Exhale (2–12s)</label>
                        <input
                          type="number"
                          id="kExhale"
                          min="2"
                          max="12"
                          value={kitForm.exhaleSeconds}
                          onChange={(e) => setKitForm({ ...kitForm, exhaleSeconds: e.target.value })}
                        />
                      </div>
                      <div className="form-row">
                        <label htmlFor="kHoldAfter">Rest (0–10s)</label>
                        <input
                          type="number"
                          id="kHoldAfter"
                          min="0"
                          max="10"
                          value={kitForm.holdAfterExhaleSeconds}
                          onChange={(e) => setKitForm({ ...kitForm, holdAfterExhaleSeconds: e.target.value })}
                        />
                      </div>
                    </div>
                    <div className="form-row-inline">
                      <div className="form-row">
                        <label htmlFor="kCycles">Recommended Cycles (1–15)</label>
                        <input
                          type="number"
                          id="kCycles"
                          min="1"
                          max="15"
                          value={kitForm.recommendedCycles}
                          onChange={(e) => setKitForm({ ...kitForm, recommendedCycles: e.target.value })}
                        />
                      </div>
                      <div className="form-row" style={{ display: 'flex', justifyContent: 'center' }}>
                        <div className="checkbox-wrap" style={{ marginTop: '1.2rem' }}>
                          <input
                            type="checkbox"
                            id="kAllowSkipHold"
                            checked={kitForm.allowSkipHold}
                            onChange={(e) => setKitForm({ ...kitForm, allowSkipHold: e.target.checked })}
                          />
                          <label htmlFor="kAllowSkipHold">Allow students to skip breath-hold phases</label>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="cdk-builder-section">
                    <div className="cdk-builder-header">
                      <h4>Guided Steps / Prompts ({kitForm.steps.length})</h4>
                      <button type="button" className="btn-res cdk-add-step-btn" onClick={addKitStep}>
                        <i className="fas fa-plus"></i> Add Step
                      </button>
                    </div>

                    {kitForm.steps.map((step, idx) => (
                      <div key={idx} className="cdk-step-editor-row">
                        <div className="cdk-step-editor-top">
                          <span className="cdk-step-num">Step {idx + 1}</span>
                          {kitForm.steps.length > 1 && (
                            <button
                              type="button"
                              className="cdk-remove-step-btn"
                              onClick={() => removeKitStep(idx)}
                            >
                              Remove
                            </button>
                          )}
                        </div>

                        {kitForm.modality === 'GROUNDING' && (
                          <>
                            <div className="form-row-inline">
                              <div className="form-row">
                                <label>Item Count</label>
                                <input
                                  type="number"
                                  min="1"
                                  max="10"
                                  value={step.count}
                                  onChange={(e) => updateKitStep(idx, 'count', e.target.value)}
                                />
                              </div>
                              <div className="form-row">
                                <label>Sense Label</label>
                                <input
                                  type="text"
                                  placeholder="SEE, TOUCH, HEAR..."
                                  value={step.sense}
                                  onChange={(e) => updateKitStep(idx, 'sense', e.target.value)}
                                />
                              </div>
                              <div className="form-row">
                                <label>Step Heading</label>
                                <input
                                  type="text"
                                  placeholder="e.g., 5 things you can see"
                                  value={step.prompt}
                                  onChange={(e) => updateKitStep(idx, 'prompt', e.target.value)}
                                />
                              </div>
                            </div>
                            <div className="form-row">
                              <label>Instruction</label>
                              <input
                                type="text"
                                placeholder="Supportive sensory guidance..."
                                value={step.desc}
                                onChange={(e) => updateKitStep(idx, 'desc', e.target.value)}
                              />
                            </div>
                            <div className="form-row">
                              <label>Checklist Prompts (one line per checkable item)</label>
                              <textarea
                                rows="2"
                                value={step.itemsText}
                                onChange={(e) => updateKitStep(idx, 'itemsText', e.target.value)}
                              ></textarea>
                            </div>
                          </>
                        )}

                        {kitForm.modality === 'MUSCLE' && (
                          <>
                            <div className="form-row-inline">
                              <div className="form-row">
                                <label>Muscle Group</label>
                                <input
                                  type="text"
                                  placeholder="e.g., Shoulders and Neck"
                                  value={step.target}
                                  onChange={(e) => updateKitStep(idx, 'target', e.target.value)}
                                />
                              </div>
                              <div className="form-row">
                                <label>Gentle Tension (s)</label>
                                <input
                                  type="number"
                                  min="2"
                                  max="10"
                                  value={step.tenseSeconds}
                                  onChange={(e) => updateKitStep(idx, 'tenseSeconds', e.target.value)}
                                />
                              </div>
                              <div className="form-row">
                                <label>Release (s)</label>
                                <input
                                  type="number"
                                  min="4"
                                  max="20"
                                  value={step.releaseSeconds}
                                  onChange={(e) => updateKitStep(idx, 'releaseSeconds', e.target.value)}
                                />
                              </div>
                            </div>
                            <div className="form-row">
                              <label>Tension Guidance</label>
                              <input
                                type="text"
                                value={step.tenseTip}
                                onChange={(e) => updateKitStep(idx, 'tenseTip', e.target.value)}
                              />
                            </div>
                            <div className="form-row">
                              <label>Release Guidance</label>
                              <input
                                type="text"
                                value={step.releaseTip}
                                onChange={(e) => updateKitStep(idx, 'releaseTip', e.target.value)}
                              />
                            </div>
                          </>
                        )}

                        {kitForm.modality === 'JOURNAL' && (
                          <>
                            <div className="form-row">
                              <label>Reflection Prompt</label>
                              <input
                                type="text"
                                placeholder="e.g., One small moment that brought comfort today"
                                value={step.prompt}
                                onChange={(e) => updateKitStep(idx, 'prompt', e.target.value)}
                              />
                            </div>
                            <div className="form-row">
                              <label>Input Placeholder</label>
                              <input
                                type="text"
                                value={step.placeholder}
                                onChange={(e) => updateKitStep(idx, 'placeholder', e.target.value)}
                              />
                            </div>
                          </>
                        )}

                        {kitForm.modality === 'AFFIRMATION' && (
                          <>
                            <div className="form-row">
                              <label>Grounded Reminder</label>
                              <textarea
                                rows="2"
                                placeholder="Supportive, non-judgmental statement..."
                                value={step.quote}
                                onChange={(e) => updateKitStep(idx, 'quote', e.target.value)}
                              ></textarea>
                            </div>
                            <div className="form-row">
                              <label>Reflective Self-Check Question</label>
                              <input
                                type="text"
                                placeholder="Optional quiet question for the student..."
                                value={step.prompt}
                                onChange={(e) => updateKitStep(idx, 'prompt', e.target.value)}
                              />
                            </div>
                          </>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                <div className="form-row">
                  <label htmlFor="kCompletion">Completion Note</label>
                  <input
                    type="text"
                    id="kCompletion"
                    value={kitForm.completionMessage}
                    onChange={(e) => setKitForm({ ...kitForm, completionMessage: e.target.value })}
                  />
                </div>
              </form>
            </div>

            <div className="res-modal-footer">
              <button type="button" className="btn-res" onClick={closeKitModal}>
                Cancel
              </button>
              <button type="button" className="btn-res primary" onClick={handleSaveExercise}>
                <i className="fas fa-check"></i> Save Intervention
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Notification Toast */}
      {toastMsg && <div className="res-toast">{toastMsg}</div>}
    </div>
  );
}
