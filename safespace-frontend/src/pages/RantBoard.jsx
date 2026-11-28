import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { postsApi, calmDownApi, chatApi } from '../services/api';
import { getLinkAttributes } from '../utils/resourceUtils';
import '../styles/rant.css';

const EMOTIONS = [
  { label: 'Sad' },
  { label: 'Angry' },
  { label: 'Anxious' },
  { label: 'Lonely' },
  { label: 'Frustrated' },
  { label: 'Neutral' },
  { label: 'Relieved' },
  { label: 'Happy' }
];

const PROFANITY_WORDS = [
  // English
  'fuck', 'fucking', 'fucker', 'motherfucker',
  'shit', 'bullshit', 'bitch', 'asshole', 'cunt', 'bastard', 'dumbass', 'jackass',
  'faggot', 'retard', 'nigger', 'slut', 'whore',

  // Tagalog
  'putangina', 'tangina', 'tang ina', 'pota', 'potangina', 'tanginamo', 'tangina mo',
  'gago', 'gaga', 'tarantado', 'tarantada', 'ulol', 'bobo', 'tanga', 'inutil',
  'kupal', 'pakyu', 'pakshet', 'punyeta', 'leche', 'lintik', 'bwisit', 'buwisit', 'hinayupak', 'hudas',
  'kantot', 'kantutan', 'kinantot', 'pokpok', 'bayag', 'titi', 'puke', 'pepe', 'pekpek', 'chupa', 'tsupa', 'hindot',

  // Bisaya / Cebuano
  'esmeringhoy', 'esmiringhoy', 'esmiringkokiks', 'esmeringkokes',
  'yawa', 'ywa', 'yw', 'yua', 'yawo', 'yawaa', 'kayawa', 'giyawa', 'pisting yawa', 'pesteng yawa',
  'boang', 'buang', 'bwang', 'bwng', 'boang-boang', 'buang-buang',
  'pisti', 'piste', 'peste', 'pisteha', 'pisting',
  'giatay', 'atay', 'kayatay',
  'bilat', 'burikat', 'oten', 'pukingkay', 'bogo', 'bugo',
  'iyot', 'iyt', 'iyotan', 'iyota', 'nag-iyot', 'nagiyot', 'makig-iyot', 'makigiyot',
  'gi-iyot', 'giyot', 'mangiyot', 'mangi-iyot', 'mag-iyot', 'magiyot', 'ka-iyot', 'kaiyot',
  'pa-iyot', 'paiyot', 'kolera', 'lubot',
  'uwag', 'uwagan', 'gi uwagan', 'gi-uwagan', 'giuwagan', 'kauwag', 'kauwagan'
];

const CRISIS_KEYWORDS = [
  // English
  'suicide', 'suicidal', 'want to die', 'i want to die', 'kill myself', 'end my life', 'end it all',
  'can t go on', 'cant go on', 'don t want to live', 'dont want to live', 'tired of living', 'tired of life',
  'wish i was dead', 'wish i were dead', 'better off dead', 'hang myself', 'slit my wrists', 'overdose',
  // Tagalog
  'mamatay', 'magpakamatay', 'magpapakamatay', 'magpapatiwakal', 'magpatiwakal',
  'gusto kong mamatay', 'gusto ko mamatay', 'gusto ko na mamatay', 'gusto ko nang mamatay',
  'sana mamatay na ako', 'mamatay na lang ako', 'sana mawala na lang ako',
  'ayaw ko na mabuhay', 'ayoko na mabuhay', 'ayaw ko nang mabuhay', 'ayoko nang mabuhay',
  'patayin ko ang sarili ko', 'patayin ang sarili', 'magbigti', 'maglaslas',
  // Bisaya
  'gusto nako mamatay', 'gusto naku mamatay', 'gusto nko mamatay', 'gusto nku mamatay',
  'gusto na ko mamatay', 'gusto na ku mamatay', 'gusto na mamatay',
  'mamatay na ko', 'mamatay na ku', 'mamatay nako', 'mamatay naku', 'mamatay nko', 'mamatay nku',
  'mamatay na lang ko', 'mamatay na lang ku', 'mamatay nlng ko', 'mamatay nlng ku',
  'sana mamatay na ko', 'sana mamatay na ku', 'sana mamatay ko', 'sana mamatay ku',
  'hikog', 'maghikog', 'maghikog ko', 'maghikog ku', 'maghikog nako', 'maghikog naku', 'maghikog nko', 'maghikog nku',
  'maghikog na lang ko', 'maghikog nlng ko', 'ihikog', 'naghikog',
  'magpakamatay', 'magpakamatay ko', 'magpakamatay ku', 'magpakamatay na ko', 'magpakamatay nako', 'magpakamatay naku',
  'patyon nako ang akong kaugalingon', 'patyon naku ang akong kaugalingon',
  'patyon nako akong kaugalingon', 'patyon naku akong kaugalingon', 'patyon naku akung kaugalingon',
  'patyon nko akong kaugalingon', 'patyon nku akung kaugalingon',
  'patyon ko akong kaugalingon', 'patyon ko akung kaugalingon',
  'di na ko gusto mabuhi', 'dili na ko gusto mabuhi', 'di na ku ganahan mabuhi', 'dili na ku ganahan mabuhi',
  'di nako ganahan mabuhi', 'di naku ganahan mabuhi',
  'di na naku kaya', 'di na nako makaya', 'di nako kaya', 'di naku kaya', 'di na nku kaya',
  'gikapoy na ko mabuhi', 'kapoy na mabuhi', 'kapoy na kaayo mabuhi', 'gikapoy nako sa kinabuhi', 'gikapoy naku sa kinabuhi',
  'wa na koy rason mabuhi', 'wala na koy rason mabuhi', 'wala na koy pulos', 'wa na koy pulos',
  'wa nay gamit akong kinabuhi', 'gusto nako mawala', 'gusto naku mawala'
];

const SAFE_IDIOMS = [
  'mamatay sa katawa', 'mamatay kog katawa', 'mamatay ku ug katawa',
  'mamatay ko sa katawa', 'mamatay ku sa katawa', 'mamatay sa tawa',
  'mamatay sa kilig', 'mamatay ko sa kilig'
];

function isSafeForPeerFeed(post) {
  if (!post || post.flagged || post.archived) return false;
  const text = post.content || '';
  if (!text.trim()) return true;

  const normalized = text.toLowerCase().replace(/[^a-z0-9\s']/g, ' ').replace(/\s+/g, ' ').trim();

  // 1. Check profanity & sensitive words
  for (const w of PROFANITY_WORDS) {
    const normW = w.toLowerCase().replace(/[^a-z0-9\s']/g, ' ').replace(/\s+/g, ' ').trim();
    if (normW && new RegExp(`\\b${normW}\\b`, 'i').test(normalized)) {
      return false;
    }
  }

  // 2. Check crisis keywords
  for (const phrase of CRISIS_KEYWORDS) {
    const normPhrase = phrase.toLowerCase().replace(/[^a-z0-9\s']/g, ' ').replace(/\s+/g, ' ').trim();
    if (normPhrase && new RegExp(`\\b${normPhrase}\\b`, 'i').test(normalized)) {
      let isSafe = false;
      for (const idiom of SAFE_IDIOMS) {
        if (normalized.includes(idiom)) {
          isSafe = true;
          break;
        }
      }
      if (!isSafe) {
        return false;
      }
    }
  }

  return true;
}

const FALLBACK_EXERCISES = [
  {
    exerciseCode: 'grounding-54321',
    title: '5-4-3-2-1 Sensory Grounding',
    subtitle: 'Anchor attention in the present room using five physical senses.',
    rationale: 'Orienting to concrete sensory details helps stabilize attention when emotions feel intense.',
    modality: 'GROUNDING',
    icon: 'fas fa-hand',
    emotionTags: '',
    minEnergy: 7,
    maxEnergy: 10,
    crisisSafe: true,
    priority: 5,
    steps: [
      { count: 5, sense: 'SEE', prompt: '5 things you can see', desc: 'Look around your space and notice five ordinary objects in view.', items: ['1. Something in front of you', '2. A surface or wall nearby', '3. An object within arm\'s reach', '4. A source of light or shadow', '5. One small detail you had not noticed'] },
      { count: 4, sense: 'TOUCH', prompt: '4 things you can feel', desc: 'Notice four physical sensations against your hands, feet, or posture.', items: ['1. Both feet resting on the floor', '2. Fabric of your clothing', '3. Support of the chair or desk', '4. Temperature of the air on your skin'] },
      { count: 3, sense: 'HEAR', prompt: '3 sounds you can hear', desc: 'Pause quietly and identify three distinct sounds near or far.', items: ['1. A steady background hum or fan', '2. A distant sound outside', '3. The sound of your own breathing'] },
      { count: 2, sense: 'SMELL', prompt: '2 scents around you', desc: 'Breathe gently through your nose and notice two familiar scents.', items: ['1. Fresh air, paper, or soap nearby', '2. A familiar everyday scent'] },
      { count: 1, sense: 'TASTE', prompt: '1 taste you notice', desc: 'Notice one neutral taste right now, or take a slow sip of water.', items: ['1. Water, mint, or a neutral breath'] }
    ],
    completionMessage: 'You completed the grounding check-in. Support resources remain available whenever needed.'
  },
  {
    exerciseCode: 'box-breathing-444',
    title: 'Slow Box Breathing',
    subtitle: 'Steady four-part breath pacing to regulate physical tension.',
    rationale: 'A balanced breathing rhythm helps settle autonomic tension.',
    modality: 'BREATHING',
    icon: 'fas fa-wind',
    emotionTags: 'Anxious,Frustrated,Angry,Neutral',
    minEnergy: 4,
    maxEnergy: 7,
    crisisSafe: false,
    priority: 10,
    inhaleSeconds: 4,
    holdSeconds: 4,
    exhaleSeconds: 4,
    holdAfterExhaleSeconds: 4,
    recommendedCycles: 4,
    allowSkipHold: true,
    steps: [],
    completionMessage: 'Well done taking a steady pause for your breathing.'
  },
  {
    exerciseCode: 'pmr-5-step',
    title: 'Progressive Muscle Relaxation',
    subtitle: 'Release physical tightness step by step across five muscle groups.',
    rationale: 'Gentle contrast between muscle tension and release helps your body let go of stress.',
    modality: 'MUSCLE',
    icon: 'fas fa-person',
    emotionTags: 'Angry,Frustrated,Anxious',
    minEnergy: 4,
    maxEnergy: 8,
    crisisSafe: false,
    priority: 20,
    steps: [
      { target: 'Hands and Forearms', tenseSeconds: 5, releaseSeconds: 10, tenseTip: 'Clench both hands moderately without causing pain.', releaseTip: 'Unclench your fingers completely and notice warmth returning to your palms.' },
      { target: 'Shoulders and Neck', tenseSeconds: 5, releaseSeconds: 10, tenseTip: 'Lift both shoulders gently toward your ears.', releaseTip: 'Let your shoulders drop down fully and rest heavy.' },
      { target: 'Forehead and Jaw', tenseSeconds: 5, releaseSeconds: 10, tenseTip: 'Squint gently and press your lips together without clenching hard.', releaseTip: 'Unclench your jaw, part your teeth slightly, and smooth your forehead.' },
      { target: 'Chest and Upper Back', tenseSeconds: 5, releaseSeconds: 10, tenseTip: 'Draw a steady breath and gently draw your shoulder blades back.', releaseTip: 'Exhale slowly and let your upper back settle into the chair.' },
      { target: 'Feet and Calves', tenseSeconds: 5, releaseSeconds: 10, tenseTip: 'Press your heels lightly against the floor and flex your toes.', releaseTip: 'Release your feet completely and let your legs rest still.' }
    ],
    completionMessage: 'Take one final unhurried breath and notice where your body feels lighter.'
  },
  {
    exerciseCode: 'three-good-things',
    title: '3 Good Things Journal',
    subtitle: 'Record three small, concrete moments of steadiness or gratitude.',
    rationale: 'Quiet written reflection supports perspective during low-to-moderate emotional heaviness.',
    modality: 'JOURNAL',
    icon: 'fas fa-pen',
    emotionTags: 'Sad,Lonely,Neutral,Relieved,Happy',
    minEnergy: 1,
    maxEnergy: 6,
    crisisSafe: false,
    priority: 25,
    steps: [
      { prompt: 'One small moment or person that brought comfort today', placeholder: 'Write a brief private note...' },
      { prompt: 'Something ordinary you appreciated seeing, hearing, or tasting', placeholder: 'Even a quiet break or warm drink counts...' },
      { prompt: 'One effort you made today, however small', placeholder: 'Getting through class, resting, or asking for help...' }
    ],
    completionMessage: 'Saved privately to your account. Only you can view or delete your journal entries.'
  },
  {
    exerciseCode: 'mindful-affirmations',
    title: 'Grounded Reflection Prompts',
    subtitle: 'Read non-judgmental reminders paired with a brief self-check prompt.',
    rationale: 'A brief reflective pause supports steady self-awareness without pressure.',
    modality: 'AFFIRMATION',
    icon: 'fas fa-compass',
    emotionTags: 'Sad,Lonely,Neutral,Relieved,Happy',
    minEnergy: 1,
    maxEnergy: 4,
    crisisSafe: false,
    priority: 12,
    steps: [
      { quote: 'You do not have to resolve everything today. Taking the next manageable step is enough.', prompt: 'What is one manageable step you can take in the next hour?' },
      { quote: 'Rest is part of recovery, not a reward you have to earn first.', prompt: 'What kind of brief rest does your mind or body need right now?' },
      { quote: 'Difficult afternoons do not erase the progress you have already made.', prompt: 'Think of a past challenge you navigated. What helped you get through it?' }
    ],
    completionMessage: 'Thank you for pausing to check in with yourself.'
  }
];

const KIT_MODALITY_LABELS = {
  BREATHING: 'Breathing',
  GROUNDING: 'Grounding',
  MUSCLE: 'Muscle Relaxation',
  JOURNAL: 'Journal',
  AFFIRMATION: 'Affirmations'
};

function buildBreathingPhases(exercise, pace = 'STANDARD', skipHold = false) {
  let inhale = Number(exercise?.inhaleSeconds) || 4;
  let hold = exercise?.holdSeconds !== undefined && exercise?.holdSeconds !== null ? Number(exercise.holdSeconds) : 4;
  let exhale = Number(exercise?.exhaleSeconds) || 4;
  let holdAfter = exercise?.holdAfterExhaleSeconds !== undefined && exercise?.holdAfterExhaleSeconds !== null ? Number(exercise.holdAfterExhaleSeconds) : 4;

  if (pace === 'GENTLE') {
    inhale = Math.max(3, inhale - 1);
    exhale = Math.max(3, exhale - 1);
    if (hold > 0) hold = Math.max(2, hold - 1);
    if (holdAfter > 0) holdAfter = Math.max(2, holdAfter - 1);
  } else if (pace === 'SLOW') {
    inhale = Math.min(8, inhale + 1);
    exhale = Math.min(10, exhale + 1);
  }

  if (skipHold && exercise?.allowSkipHold !== false) {
    hold = 0;
    holdAfter = 0;
  }

  const customSteps = Array.isArray(exercise?.steps) ? exercise.steps : [];
  const findInstruction = (phaseName, fallback) => {
    const match = customSteps.find((s) => s.phase === phaseName);
    return match?.instruction || fallback;
  };

  const phases = [
    {
      name: 'Inhale',
      sub: findInstruction('inhale', 'Breathe in gently through your nose.'),
      duration: inhale,
      phaseClass: 'inhale',
      sphereText: 'Inhale'
    }
  ];

  if (hold > 0) {
    phases.push({
      name: 'Hold',
      sub: findInstruction('hold', 'Pause comfortably without straining.'),
      duration: hold,
      phaseClass: 'hold',
      sphereText: 'Hold'
    });
  }

  phases.push({
    name: 'Exhale',
    sub: findInstruction('exhale', 'Exhale slowly and evenly through your mouth.'),
    duration: exhale,
    phaseClass: 'exhale',
    sphereText: 'Exhale'
  });

  if (holdAfter > 0) {
    phases.push({
      name: 'Rest',
      sub: findInstruction('holdAfterExhale', 'Rest quietly before your next breath.'),
      duration: holdAfter,
      phaseClass: 'hold-empty',
      sphereText: 'Rest'
    });
  }

  return phases;
}

function getTimeAgo(dateStr) {
  if (!dateStr) return 'just now';
  const past = new Date(dateStr).getTime();
  const now = Date.now();
  const diffSec = Math.max(0, Math.floor((now - past) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
}

function getEmoji() {
  return '';
}

function getCategoryIcon(cat) {
  const map = {
    'HOTLINE': 'fas fa-phone-volume',
    'CAMPUS': 'fas fa-building-columns',
    'EXTERNAL_LINK': 'fas fa-globe',
    'CHAT_SERVICE': 'fas fa-comment-medical',
    'ARTICLE': 'fas fa-book-open'
  };
  return map[cat] || 'fas fa-link';
}

function getCategoryLabel(cat) {
  const map = {
    'HOTLINE': 'Hotline',
    'CAMPUS': 'Campus Service',
    'EXTERNAL_LINK': 'External Resource',
    'CHAT_SERVICE': 'Chat Support',
    'ARTICLE': 'Article'
  };
  return map[cat] || 'Resource';
}

function renderResourceCard(r, key) {
  const { href, target, rel, isTel, isSms } = getLinkAttributes(r.link, r.category);
  const defaultIcon = isTel
    ? 'fas fa-phone'
    : isSms
      ? 'fas fa-comment'
      : r.category === 'CAMPUS'
        ? 'fas fa-building-columns'
        : 'fas fa-link';
  const iconClass = r.icon || defaultIcon;
  const catLabel = getCategoryLabel(r.category);
  const isUrgent = !!r.crisisOnly;

  return (
    <a
      key={key !== undefined ? key : r.id || r.title}
      className={`resource-card ${isUrgent ? 'urgent' : ''}`}
      href={href}
      target={target}
      rel={rel}
      onClick={(e) => {
        if (!href || href === '#') {
          e.preventDefault();
        }
      }}
    >
      <div className="resource-card-icon">
        <i className={iconClass}></i>
      </div>
      <div className="resource-card-body">
        <div className="resource-card-title">
          {r.title}
          {isUrgent && <span className="resource-urgent-badge">Crisis</span>}
        </div>
        {r.description && <div className="resource-card-desc">{r.description}</div>}
        <span className="resource-card-cat">{catLabel}</span>
      </div>
      <i className={`fas ${isTel ? 'fa-phone' : isSms ? 'fa-comment' : 'fa-arrow-up-right-from-square'} resource-card-arrow`}></i>
    </a>
  );
}

export default function RantBoard() {
  const location = useLocation();
  const navigate = useNavigate();
  const { role, fullName, username } = useAuth();
  const isProfessional = role === 'PROFESSIONAL' || role === 'SUPER_ADMIN';

  // Active Tab: 'share', 'feed', 'mine', 'calm', 'resources'
  const [activeTab, setActiveTab] = useState(isProfessional ? 'feed' : 'share');
  const [counselorCarePackages, setCounselorCarePackages] = useState([]);
  const [dismissedCareIds, setDismissedCareIds] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('safespace_dismissed_care_packages') || '[]');
    } catch {
      return [];
    }
  });
  const handledExerciseParamRef = useRef(null);

  // Share form states
  const [selectedEmotion, setSelectedEmotion] = useState('Anxious');
  const [energyScore, setEnergyScore] = useState(5);
  const [content, setContent] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [contentBlocked, setContentBlocked] = useState(false);
  const [autoReplyData, setAutoReplyData] = useState(null); // { autoReply, flagged, contextualResources }
  const [toastMessage, setToastMessage] = useState('');
  const [cooldownSeconds, setCooldownSeconds] = useState(0);

  // Anti-flood / mindful breathing cooldown between submissions
  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = setInterval(() => {
      setCooldownSeconds((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldownSeconds]);

  // Crisis resource banner state (shown when energyScore >= 9)
  const [crisisBannerVisible, setCrisisBannerVisible] = useState(false);
  const [crisisBannerDismissed, setCrisisBannerDismissed] = useState(false);
  const [crisisResources, setCrisisResources] = useState([]);

  // Feed states
  const [posts, setPosts] = useState([]);
  const [feedPage, setFeedPage] = useState(0);
  const [feedTotalPages, setFeedTotalPages] = useState(0);
  const [feedTotalElements, setFeedTotalElements] = useState(0);
  const [feedEmotion, setFeedEmotion] = useState('ALL');
  const [feedLoading, setFeedLoading] = useState(false);

  // My Posts
  const [myPosts, setMyPosts] = useState([]);
  const [myPostsLoading, setMyPostsLoading] = useState(false);
  const [myPostsFilter, setMyPostsFilter] = useState('ACTIVE');
  const [deleteModal, setDeleteModal] = useState({ open: false, postId: null, pseudonym: '', content: '' });
  const [postActionLoadingId, setPostActionLoadingId] = useState(null);

  // Unread tracker for My Posts notification badge
  const [lastSeenMyPostsAt, setLastSeenMyPostsAt] = useState(() => {
    try {
      const saved = localStorage.getItem('safespace_last_seen_my_posts');
      if (saved) return parseInt(saved, 10);
      const now = Date.now();
      localStorage.setItem('safespace_last_seen_my_posts', String(now));
      return now;
    } catch {
      return Date.now();
    }
  });

  // Student Resources
  const [resources, setResources] = useState([]);
  const [resourcesLoading, setResourcesLoading] = useState(false);

  // Dynamic Calm-Down Kit Catalog, Preferences & Private Journal
  const [kitExercises, setKitExercises] = useState(FALLBACK_EXERCISES);
  const [kitLoading, setKitLoading] = useState(false);
  const [kitFilter, setKitFilter] = useState('ALL');
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [journalDrawerOpen, setJournalDrawerOpen] = useState(false);
  const [kitPreferences, setKitPreferences] = useState({
    pinnedExerciseCodes: [],
    preferredPace: 'STANDARD',
    skipBreathHold: false,
    preferredModality: 'ANY'
  });
  const [journalHistory, setJournalHistory] = useState([]);

  // Calm-Down Kit Modal State
  const [kitModalOpen, setKitModalOpen] = useState(false);
  const [activeExercise, setActiveExercise] = useState(null);
  const [activeSessionId, setActiveSessionId] = useState(null);
  const [sessionFeedback, setSessionFeedback] = useState(null);
  const [isKitPaused, setIsKitPaused] = useState(false);
  const [kitStep, setKitStep] = useState(0);
  const [kitCountdown, setKitCountdown] = useState(4);
  const [breathingCycle, setBreathingCycle] = useState(1);
  const [groundingChecks, setGroundingChecks] = useState({});
  const [journalInputs, setJournalInputs] = useState({});
  const [journalSaving, setJournalSaving] = useState(false);
  const [journalSavedResult, setJournalSavedResult] = useState(null);
  const [affirmationNote, setAffirmationNote] = useState('');
  const kitTimerRef = useRef(null);
  const kitStepRef = useRef(0);
  const kitCountdownRef = useRef(4);
  const kitOpenedAtRef = useRef(null);

  // Pre-submission crisis resources banner listener (energyScore >= 9)
  useEffect(() => {
    if (energyScore >= 9 && !crisisBannerDismissed) {
      postsApi.getCrisisResources().then((res) => {
        if (res && res.length > 0) {
          setCrisisResources(res);
          setCrisisBannerVisible(true);
        }
      }).catch(() => { });
    } else if (energyScore < 9) {
      setCrisisBannerVisible(false);
      setCrisisBannerDismissed(false);
    }
  }, [energyScore, crisisBannerDismissed]);

  const showToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(''), 3500);
  };

  // Check profanity on textarea change
  const handleContentChange = (e) => {
    const val = e.target.value;
    setContent(val);

    const normalized = val.toLowerCase().replace(/[^a-z0-9\s']/g, ' ').replace(/\s+/g, ' ').trim();
    let blocked = false;
    for (const w of PROFANITY_WORDS) {
      const normW = w.toLowerCase().replace(/[^a-z0-9\s']/g, ' ').replace(/\s+/g, ' ').trim();
      if (normW && new RegExp(`\\b${normW}\\b`, 'i').test(normalized)) {
        blocked = true;
        break;
      }
    }
    setContentBlocked(blocked);
  };

  // Fetch Feed Posts
  const loadFeed = useCallback(async (pageToLoad = 0, append = false) => {
    setFeedLoading(true);
    try {
      const data = await postsApi.getPosts({
        page: pageToLoad,
        size: 10,
        emotion: feedEmotion
      });
      const contentList = Array.isArray(data) ? data : data.content || [];
      const safeContentList = contentList.filter(isSafeForPeerFeed);
      const totalPages = data.totalPages !== undefined ? data.totalPages : 1;
      const totalElems = data.totalElements !== undefined ? data.totalElements : safeContentList.length;

      setPosts((prev) => append ? [...prev, ...safeContentList] : safeContentList);
      setFeedPage(pageToLoad);
      setFeedTotalPages(totalPages);
      setFeedTotalElements(totalElems);
    } catch (err) {
      console.warn('Feed load error:', err);
    } finally {
      setFeedLoading(false);
    }
  }, [feedEmotion]);

  // Fetch My Posts
  const loadMyPosts = useCallback(async (silent = false) => {
    if (isProfessional) return;
    if (!silent) setMyPostsLoading(true);
    try {
      const data = await postsApi.getMyPosts();
      setMyPosts(Array.isArray(data) ? data : data.content || []);
    } catch (err) {
      console.warn('My posts load error:', err);
    } finally {
      if (!silent) setMyPostsLoading(false);
    }
  }, [isProfessional]);

  // Fetch Resources
  const loadResources = useCallback(async (silent = false) => {
    if (!silent) setResourcesLoading(true);
    try {
      const data = await postsApi.getResources();
      setResources(Array.isArray(data) ? data : (data.content || []));
    } catch (err) {
      console.warn('Resources load error:', err);
    } finally {
      if (!silent) setResourcesLoading(false);
    }
  }, []);

  // Fetch Dynamic Calm-Down Kit, Student Comfort Preferences & Private Journal
  const loadCalmDownData = useCallback(async (silent = false) => {
    if (isProfessional) return;
    if (!silent) setKitLoading(true);
    try {
      const [exData, prefData, journalData, userSess] = await Promise.all([
        calmDownApi.getActiveExercises().catch(() => null),
        calmDownApi.getPreferences().catch(() => null),
        calmDownApi.getJournalEntries().catch(() => []),
        username ? chatApi.getUserSessions(username).catch(() => []) : Promise.resolve([])
      ]);
      if (Array.isArray(exData) && exData.length > 0) {
        setKitExercises(exData);
      }
      if (Array.isArray(userSess)) {
        const careList = userSess.filter((s) => s && s.status === 'CARE_PACKAGE');
        setCounselorCarePackages(careList);
      }
      if (prefData) {
        setKitPreferences({
          pinnedExerciseCodes: Array.isArray(prefData.pinnedExerciseCodes) ? prefData.pinnedExerciseCodes : [],
          preferredPace: prefData.preferredPace || 'STANDARD',
          skipBreathHold: Boolean(prefData.skipBreathHold),
          preferredModality: prefData.preferredModality || 'ANY'
        });
      }
      setJournalHistory(Array.isArray(journalData) ? journalData : []);
    } catch (err) {
      console.warn('Calm-Down Kit load error:', err);
    } finally {
      if (!silent) setKitLoading(false);
    }
  }, [isProfessional]);

  // Initial load
  useEffect(() => {
    loadFeed(0, false);
    if (!isProfessional) {
      loadMyPosts();
      loadResources();
      loadCalmDownData();
    }
  }, [loadFeed, loadMyPosts, loadResources, loadCalmDownData, isProfessional]);

  // Deep-link handling for ?tab=calm|resources and ?exercise=<code>
  useEffect(() => {
    if (isProfessional) return;
    const params = new URLSearchParams(location.search || '');
    const requestedTab = params.get('tab');
    if (requestedTab === 'calm' || requestedTab === 'resources' || requestedTab === 'share' || requestedTab === 'feed') {
      setActiveTab(requestedTab);
      if (requestedTab === 'calm') loadCalmDownData(kitExercises.length > 0);
      if (requestedTab === 'resources') loadResources(resources.length > 0);
    }
  }, [location.search, isProfessional, loadCalmDownData, loadResources, kitExercises.length, resources.length]);

  useEffect(() => {
    if (isProfessional) return;
    const params = new URLSearchParams(location.search || '');
    const exCode = params.get('exercise');
    if (!exCode || handledExerciseParamRef.current === exCode) return;
    const matched = kitExercises.find((ex) => ex.exerciseCode === exCode);
    if (matched) {
      handledExerciseParamRef.current = exCode;
      setActiveTab('calm');
      openExercise(matched);
    }
  }, [location.search, kitExercises, isProfessional]);

  const handleDismissCarePackage = (sessionId) => {
    if (!sessionId) return;
    setDismissedCareIds((prev) => {
      const next = prev.includes(sessionId) ? prev : [...prev, sessionId];
      try {
        localStorage.setItem('safespace_dismissed_care_packages', JSON.stringify(next));
      } catch { }
      return next;
    });
  };

  // Handle Tab Switch
  const handleSwitchTab = (tabId) => {
    if (isProfessional && tabId !== 'feed') return;
    setActiveTab(tabId);
    if (tabId === 'feed') loadFeed(0, false);
    if (tabId === 'mine') {
      const now = Date.now();
      setLastSeenMyPostsAt(now);
      try {
        localStorage.setItem('safespace_last_seen_my_posts', String(now));
      } catch { }
      loadMyPosts(myPosts.length > 0);
    }
    if (tabId === 'calm') loadCalmDownData(kitExercises.length > 0);
    if (tabId === 'resources') loadResources(resources.length > 0);
  };

  useEffect(() => {
    if (activeTab === 'mine') {
      const now = Date.now();
      setLastSeenMyPostsAt(now);
      try {
        localStorage.setItem('safespace_last_seen_my_posts', String(now));
      } catch { }
    }
  }, [activeTab]);

  // My Posts Partitions & Dynamic Unread Badge
  const activeMyPosts = useMemo(() => myPosts.filter((p) => !p.archived), [myPosts]);
  const archivedMyPosts = useMemo(() => myPosts.filter((p) => !!p.archived), [myPosts]);

  const displayedMyPosts = useMemo(() => {
    if (myPostsFilter === 'ARCHIVED') return archivedMyPosts;
    return activeMyPosts;
  }, [myPostsFilter, activeMyPosts, archivedMyPosts]);

  const unseenMyPostsCount = useMemo(() => {
    if (activeTab === 'mine') return 0;
    if (!lastSeenMyPostsAt) return 0;
    return activeMyPosts.filter((p) => {
      const postTime = new Date(p.createdAt).getTime() || 0;
      return postTime > lastSeenMyPostsAt;
    }).length;
  }, [activeMyPosts, activeTab, lastSeenMyPostsAt]);

  // My Posts Action Handlers
  const handleArchivePost = async (postId) => {
    if (!postId) return;
    try {
      setPostActionLoadingId(`archive-${postId}`);
      await postsApi.archivePost(postId);
      showToast('Post moved to archive.');
      await loadMyPosts(true);
    } catch (err) {
      console.error('Failed to archive post:', err);
      showToast(err.message || 'Failed to archive post');
    } finally {
      setPostActionLoadingId(null);
    }
  };

  const handleRestorePost = async (postId) => {
    if (!postId) return;
    try {
      setPostActionLoadingId(`restore-${postId}`);
      await postsApi.unarchivePost(postId);
      showToast('Post restored to active posts.');
      await loadMyPosts(true);
    } catch (err) {
      console.error('Failed to restore post:', err);
      showToast(err.message || 'Failed to restore post');
    } finally {
      setPostActionLoadingId(null);
    }
  };

  const openDeleteModal = (post) => {
    setDeleteModal({
      open: true,
      postId: post.postId || post.id,
      pseudonym: post.pseudonym || 'Your Post',
      content: post.content ? (post.content.length > 80 ? post.content.substring(0, 80) + '…' : post.content) : ''
    });
  };

  const closeDeleteModal = () => {
    setDeleteModal({ open: false, postId: null, pseudonym: '', content: '' });
  };

  const handleConfirmDelete = async () => {
    if (!deleteModal.postId) return;
    try {
      setPostActionLoadingId(`delete-${deleteModal.postId}`);
      await postsApi.deletePost(deleteModal.postId);
      closeDeleteModal();
      showToast('Post permanently deleted.');
      await loadMyPosts(true);
    } catch (err) {
      console.error('Failed to delete post:', err);
      showToast(err.message || 'Failed to delete post');
    } finally {
      setPostActionLoadingId(null);
    }
  };

  // Handle Post Submit
  const handlePost = async (e) => {
    e.preventDefault();
    if (isProfessional) {
      alert('Professionals are in clinical observation mode and cannot submit rants.');
      return;
    }
    const trimmed = content.trim();
    if (!trimmed || contentBlocked) return;

    setIsSubmitting(true);
    try {
      const post = await postsApi.createPost({
        content: trimmed,
        emotionTag: selectedEmotion,
        energyScore
      });

      if (post.flagged) {
        setAutoReplyData({
          flagged: true,
          autoReply: null,
          contextualResources: post.contextualResources || [],
          calmDownKit: post.calmDownKit
        });
        showToast('Your thoughts have been heard. Help is available.');
      } else {
        setAutoReplyData({
          flagged: false,
          autoReply: post.autoReply || "Thank you for sharing your thoughts in SafeSpace.",
          contextualResources: post.contextualResources || [],
          calmDownKit: post.calmDownKit
        });
        showToast('Your post has been shared anonymously.');
      }

      setCooldownSeconds(20);
      setContent('');
      setContentBlocked(false);
      loadFeed(0, false);
      loadMyPosts();
    } catch (err) {
      showToast(err.message || 'Failed to publish post. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Dynamic Breathing Phases for Currently Open Exercise
  const activeBreathingPhases = useMemo(() => {
    if (!activeExercise || activeExercise.modality !== 'BREATHING') return [];
    return buildBreathingPhases(
      activeExercise,
      kitPreferences.preferredPace,
      kitPreferences.skipBreathHold
    );
  }, [activeExercise, kitPreferences.preferredPace, kitPreferences.skipBreathHold]);

  // Calm-Down Kit Controllers
  const openExercise = async (exerciseObj, existingSessionId = null) => {
    if (!exerciseObj) return;
    const phases = exerciseObj.modality === 'BREATHING'
      ? buildBreathingPhases(exerciseObj, kitPreferences.preferredPace, kitPreferences.skipBreathHold)
      : [];
    const firstDuration = phases.length > 0 ? phases[0].duration : 4;

    setActiveExercise(exerciseObj);
    setActiveSessionId(existingSessionId);
    setSessionFeedback(null);
    setIsKitPaused(false);
    kitStepRef.current = 0;
    kitCountdownRef.current = firstDuration;
    kitOpenedAtRef.current = Date.now();
    setKitStep(0);
    setBreathingCycle(1);
    setKitCountdown(firstDuration);
    setGroundingChecks({});
    setJournalInputs({});
    setJournalSavedResult(null);
    setAffirmationNote('');
    setKitModalOpen(true);
    document.body.style.overflow = 'hidden';
    document.body.classList.add('kit-modal-open');

    if (!existingSessionId) {
      const started = await calmDownApi.startSession({
        exerciseCode: exerciseObj.exerciseCode,
        emotionTag: selectedEmotion,
        energyScore
      });
      if (started?.sessionId) {
        setActiveSessionId(started.sessionId);
      }
    }
  };

  const recordExerciseCompletion = async (rating = null) => {
    if (rating) setSessionFeedback(rating);
    if (!activeSessionId) return;
    const elapsed = kitOpenedAtRef.current
      ? Math.max(1, Math.round((Date.now() - kitOpenedAtRef.current) / 1000))
      : 15;
    await calmDownApi.completeSession({
      sessionId: activeSessionId,
      durationSeconds: elapsed,
      feedbackRating: rating
    });
  };

  const closeKit = async (completed = false) => {
    if (kitTimerRef.current) clearInterval(kitTimerRef.current);
    if (completed && activeSessionId && !sessionFeedback) {
      recordExerciseCompletion(null);
    }
    setKitModalOpen(false);
    setActiveExercise(null);
    setActiveSessionId(null);
    document.body.style.overflow = '';
    document.body.classList.remove('kit-modal-open');
  };

  const handleUpdatePreference = async (partial) => {
    const optimistic = { ...kitPreferences, ...partial };
    setKitPreferences(optimistic);
    try {
      const saved = await calmDownApi.updatePreferences(optimistic);
      if (saved) {
        setKitPreferences({
          pinnedExerciseCodes: Array.isArray(saved.pinnedExerciseCodes) ? saved.pinnedExerciseCodes : optimistic.pinnedExerciseCodes,
          preferredPace: saved.preferredPace || optimistic.preferredPace,
          skipBreathHold: Boolean(saved.skipBreathHold),
          preferredModality: saved.preferredModality || optimistic.preferredModality
        });
      }
    } catch (err) {
      showToast(err.message || 'Unable to save preference.');
    }
  };

  const handleTogglePinExercise = async (e, exerciseCode) => {
    e.stopPropagation();
    const current = kitPreferences.pinnedExerciseCodes || [];
    const exists = current.includes(exerciseCode);
    const nextPinned = exists
      ? current.filter((c) => c !== exerciseCode)
      : [...current, exerciseCode];
    await handleUpdatePreference({ pinnedExerciseCodes: nextPinned });
    showToast(exists ? 'Removed from your saved kit.' : 'Saved to your Calm-Down Kit.');
  };

  const handleSaveJournal = async () => {
    if (!activeExercise) return;
    const steps = Array.isArray(activeExercise.steps) ? activeExercise.steps : [];
    const entries = steps
      .map((s, idx) => ({
        prompt: s.prompt || `Reflection ${idx + 1}`,
        response: (journalInputs[idx] || '').trim()
      }))
      .filter((item) => item.response.length > 0);

    if (entries.length === 0) {
      showToast('Write at least one reflection before saving.');
      return;
    }

    setJournalSaving(true);
    try {
      const res = await calmDownApi.saveJournalEntry({
        exerciseCode: activeExercise.exerciseCode,
        exerciseTitle: activeExercise.title,
        entries
      });
      setJournalSavedResult(res);
      await recordExerciseCompletion('better');
      const updatedJournal = await calmDownApi.getJournalEntries().catch(() => []);
      setJournalHistory(Array.isArray(updatedJournal) ? updatedJournal : []);
    } catch (err) {
      showToast(err.message || 'Failed to save reflection.');
    } finally {
      setJournalSaving(false);
    }
  };

  const handleDeleteJournalItem = async (id) => {
    try {
      await calmDownApi.deleteJournalEntry(id);
      setJournalHistory((prev) => prev.filter((item) => item.id !== id));
      showToast('Journal reflection permanently deleted.');
    } catch (err) {
      showToast(err.message || 'Unable to delete reflection.');
    }
  };

  // Ensure body scroll lock and modal state are cleaned up on unmount
  useEffect(() => {
    return () => {
      document.body.style.overflow = '';
      document.body.classList.remove('kit-modal-open');
    };
  }, []);

  const handleSelectBreathingPhase = (phaseIndex) => {
    if (!activeBreathingPhases[phaseIndex]) return;
    const dur = activeBreathingPhases[phaseIndex].duration;
    kitStepRef.current = phaseIndex;
    kitCountdownRef.current = dur;
    setKitStep(phaseIndex);
    setKitCountdown(dur);
  };

  // Reset phase index smoothly if user toggles Skip Breath-Hold while modal is open
  useEffect(() => {
    if (!kitModalOpen || activeExercise?.modality !== 'BREATHING' || activeBreathingPhases.length === 0) return;
    const safeIdx = kitStepRef.current >= activeBreathingPhases.length ? 0 : kitStepRef.current;
    const dur = activeBreathingPhases[safeIdx].duration;
    kitStepRef.current = safeIdx;
    kitCountdownRef.current = dur;
    setKitStep(safeIdx);
    setKitCountdown(dur);
  }, [activeBreathingPhases, kitModalOpen, activeExercise]);

  // Dynamic Breathing Timer
  useEffect(() => {
    if (!kitModalOpen || activeExercise?.modality !== 'BREATHING' || activeBreathingPhases.length === 0) return;

    kitTimerRef.current = setInterval(() => {
      if (isKitPaused) return;

      if (kitCountdownRef.current <= 1) {
        const nextStep = (kitStepRef.current + 1) % activeBreathingPhases.length;
        const nextDuration = activeBreathingPhases[nextStep].duration;
        kitStepRef.current = nextStep;
        kitCountdownRef.current = nextDuration;
        if (nextStep === 0) {
          setBreathingCycle((c) => c + 1);
        }
        setKitStep(nextStep);
        setKitCountdown(nextDuration);
      } else {
        kitCountdownRef.current -= 1;
        setKitCountdown(kitCountdownRef.current);
      }
    }, 1000);

    return () => clearInterval(kitTimerRef.current);
  }, [kitModalOpen, activeExercise, activeBreathingPhases, isKitPaused]);

  // Contextual Matching & Personalized Sorting for Calm-Down Kit Tab
  const isContextualMatch = useCallback((ex) => {
    const inEnergy = energyScore >= (ex.minEnergy || 1) && energyScore <= (ex.maxEnergy || 10);
    if (!inEnergy) return false;
    if (!ex.emotionTags || !ex.emotionTags.trim()) return true;
    const tags = ex.emotionTags.split(',').map((t) => t.trim().toLowerCase());
    return tags.includes(selectedEmotion.toLowerCase());
  }, [energyScore, selectedEmotion]);

  const displayedExercises = useMemo(() => {
    const pinnedSet = new Set(kitPreferences.pinnedExerciseCodes || []);
    return [...kitExercises]
      .map((ex) => ({
        ...ex,
        pinned: pinnedSet.has(ex.exerciseCode),
        matched: isContextualMatch(ex)
      }))
      .filter((ex) => {
        if (kitFilter === 'ALL') return true;
        if (kitFilter === 'MATCHED') return ex.matched;
        if (kitFilter === 'SAVED') return ex.pinned;
        return ex.modality === kitFilter;
      })
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        if (a.matched !== b.matched) return a.matched ? -1 : 1;
        return (a.priority || 50) - (b.priority || 50);
      });
  }, [kitExercises, kitPreferences.pinnedExerciseCodes, kitFilter, isContextualMatch]);

  // Energy Class Helper
  const getEnergyClass = (score) => {
    return score <= 4 ? 'energy-low' : score <= 7 ? 'energy-mid' : 'energy-high';
  };

  const getEnergyTagClass = (score) => {
    return score <= 4 ? 'low' : score <= 7 ? 'mid' : 'high';
  };

  return (
    <div className="rant-layout">
      {/* Toast Notification (Portaled for optimal responsive positioning across mobile & desktop) */}
      {toastMessage && createPortal(
        <div
          className="safespace-toast"
          id="safespaceToast"
          role="status"
          aria-live="polite"
        >
          <i className="fas fa-circle-check toast-icon"></i>
          <span className="toast-text">{toastMessage}</span>
          <button
            type="button"
            className="toast-dismiss-btn"
            onClick={() => setToastMessage('')}
            aria-label="Dismiss notification"
          >
            <i className="fas fa-xmark"></i>
          </button>
        </div>,
        document.body
      )}

      {/* Page Header */}
      <header className="rant-welcome" id="welcomeBanner">
        <div className="rant-welcome-inner">
          <div className="rant-welcome-left">
            <div className="rant-welcome-icon">
              <img src="/SafeSpace logo v2.svg" alt="SafeSpace Logo" className="brand-logo-img" />
            </div>
            <div>
              <h1>{isProfessional ? 'Student Expression Stream' : 'Community Reflections'}</h1>
              <p>
                {isProfessional
                  ? 'Observational clinical feed for campus sentiment tracking and early crisis detection.'
                  : 'An anonymous, confidential space to share thoughts, vent, and read shared student experiences.'}
              </p>
            </div>
          </div>
        </div>
      </header>

      {/* Tab Navigation */}
      {!isProfessional && (
        <div className="rant-tabs" id="rantTabs">
          <button
            type="button"
            className={`rant-tab ${activeTab === 'share' ? 'active' : ''}`}
            onClick={() => handleSwitchTab('share')}
          >
            <i className="fas fa-pen-to-square"></i> Share
          </button>
          <button
            type="button"
            className={`rant-tab ${activeTab === 'feed' ? 'active' : ''}`}
            onClick={() => handleSwitchTab('feed')}
          >
            <i className="fas fa-users"></i> Peer Mirror
          </button>
          <button
            type="button"
            className={`rant-tab ${activeTab === 'mine' ? 'active' : ''}`}
            onClick={() => handleSwitchTab('mine')}
          >
            <i className="fas fa-bookmark"></i> My Posts
            {unseenMyPostsCount > 0 && (
              <span className="tab-count-pill" id="myPostsCount">{unseenMyPostsCount}</span>
            )}
          </button>
          <button
            type="button"
            className={`rant-tab ${activeTab === 'calm' ? 'active' : ''}`}
            onClick={() => handleSwitchTab('calm')}
          >
            <i className="fas fa-spa"></i> Calm-Down Kit
          </button>
          <button
            type="button"
            className={`rant-tab ${activeTab === 'resources' ? 'active' : ''}`}
            onClick={() => handleSwitchTab('resources')}
          >
            <i className="fas fa-hand-holding-heart"></i> Resources
          </button>
        </div>
      )}

      {/* Main Content */}
      <div className="rant-content">

        {/* TAB 1: Share */}
        {!isProfessional && activeTab === 'share' && (
          <div className="tab-panel active" id="panelShare">
            <div className="compose-studio">

              {/* Header */}
              <div className="compose-header">

                <div>
                  <h2>Express Yourself</h2>
                  <p>Your identity stays completely detached. Be honest; this is your safe space.</p>
                </div>
              </div>

              {/* Pre-submission Crisis Resource Banner */}
              {crisisBannerVisible && crisisResources.length > 0 && (
                <div className="crisis-resource-banner" id="crisisResourceBanner" style={{ marginBottom: '1.5rem' }}>
                  <div className="crisis-banner-header">
                    <div className="crisis-banner-icon"><i className="fas fa-heart-pulse"></i></div>
                    <div>
                      <strong>Your energy is very high</strong>
                      <p>If you're in distress, these resources are here for you right now.</p>
                    </div>
                    <button
                      type="button"
                      className="crisis-banner-dismiss"
                      onClick={() => {
                        setCrisisBannerVisible(false);
                        setCrisisBannerDismissed(true);
                      }}
                      title="Dismiss banner"
                    >
                      <i className="fas fa-xmark"></i>
                    </button>
                  </div>
                  <div className="crisis-banner-resources">
                    {crisisResources.slice(0, 4).map((r, i) => {
                      const { href, target, rel, isTel } = getLinkAttributes(r.link, r.category);
                      return (
                        <a
                          key={i}
                          className="crisis-banner-link"
                          href={href}
                          target={target}
                          rel={rel}
                          onClick={(e) => {
                            if (!href || href === '#') e.preventDefault();
                          }}
                        >
                          <i className={r.icon || (isTel ? 'fas fa-phone' : 'fas fa-arrow-up-right-from-square')}></i>
                          <span>{r.title}</span>
                        </a>
                      );
                    })}
                  </div>
                </div>
              )}

              <form id="postForm" onSubmit={handlePost} autoComplete="off">

                {/* Section 1: Emotion Selection */}
                <div className="compose-segment">
                  <div className="segment-label">
                    <span className="segment-number">1</span>
                    <span>How are you feeling right now?</span>
                  </div>
                  <div className="emotion-grid" id="emotionPicker">
                    {EMOTIONS.map((e) => (
                      <button
                        key={e.label}
                        type="button"
                        className={`mood-card ${selectedEmotion === e.label ? 'selected' : ''}`}
                        onClick={() => setSelectedEmotion(e.label)}
                      >
                        <span className="mood-label">{e.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Section 2: Energy Gauge */}
                <div className="compose-segment">
                  <div className="segment-label">
                    <span className="segment-number">2</span>
                    <span>How intense does it feel?</span>
                  </div>
                  <div className="energy-gauge">
                    <div className="energy-gauge-track">
                      <span className="energy-endpoint">Calm (1)</span>
                      <input
                        type="range"
                        id="energySlider"
                        min="1"
                        max="10"
                        value={energyScore}
                        style={{
                          background: `linear-gradient(to right, #7E9F9D 0%, #243E4C ${((energyScore - 1) / 9) * 100}%, #E1E8EB ${((energyScore - 1) / 9) * 100}%, #E1E8EB 100%)`
                        }}
                        onChange={(e) => setEnergyScore(parseInt(e.target.value, 10))}
                      />
                      <span className="energy-endpoint">Intense (10)</span>
                    </div>
                    <div className={`energy-level-badge ${getEnergyClass(energyScore)}`} id="energyNumber">
                      {energyScore}
                    </div>
                  </div>
                </div>

                {/* Section 3: Expression Field */}
                <div className="compose-segment">
                  <div className="segment-label">
                    <span className="segment-number">3</span>
                    <span>What's on your mind?</span>
                  </div>
                  <div className="expression-field">
                    <textarea
                      className="expression-textarea"
                      id="postContent"
                      placeholder="Write how you feel… be honest. This is completely anonymous."
                      maxLength={5000}
                      required
                      value={content}
                      onChange={handleContentChange}
                    />
                    <div className="expression-footer">
                      <span className="char-count" id="charCount">{content.length} / 5000</span>
                    </div>
                  </div>
                </div>

                {/* Real-time Profanity Warning */}
                {contentBlocked && (
                  <div className="sensitive-warning" id="sensitiveWarning" style={{ display: 'block' }}>
                    <div className="sensitive-warning-header">
                      <div className="sensitive-warning-icon">
                        <i className="fas fa-ban"></i>
                      </div>
                      <div className="sensitive-warning-title">This content cannot be posted</div>
                    </div>
                    <div className="sensitive-warning-body">
                      Your message contains inappropriate language that cannot appear on the board.
                      Please rephrase your message to keep this a safe space for everyone.
                    </div>
                  </div>
                )}

                {/* Action Bar */}
                <div className="compose-action-bar">
                  <div className="action-bar-info">
                    <span>Your post is completely anonymous.</span>
                  </div>
                  <button
                    type="submit"
                    className={`btn-share ${contentBlocked ? 'blocked' : ''}`}
                    id="submitBtn"
                    disabled={isSubmitting || contentBlocked || !content.trim() || cooldownSeconds > 0}
                  >
                    {isSubmitting ? (
                      <>
                        <i className="fas fa-spinner fa-spin"></i> Posting...
                      </>
                    ) : cooldownSeconds > 0 ? (
                      <>
                        <i className="fas fa-wind"></i> Take a breath... ({cooldownSeconds}s)
                      </>
                    ) : contentBlocked ? (
                      <>
                        <i className="fas fa-ban"></i> Cannot Post
                      </>
                    ) : (
                      <>
                        <i className="fas fa-paper-plane"></i> Post Anonymously
                      </>
                    )}
                  </button>
                </div>
              </form>

              {/* Auto Reply (shown after post) */}
              {autoReplyData && (
                <div id="autoReplySection" style={{ display: 'block', marginTop: '1.5rem' }}>
                  {autoReplyData.flagged ? (
                    <div className="auto-reply-card crisis">
                      <h4><i className="fas fa-hand-holding-heart"></i> Your thoughts have been heard</h4>
                      <p>
                        We hear you, and we care about how you're feeling. Your post has been received.
                        A counselor has been notified and may reach out to you through the{' '}
                        <Link to="/anon-chat" style={{ color: '#243E4C', fontWeight: 700, textDecoration: 'none', borderBottom: '1.5px solid #7E9F9D' }}>
                          Anonymous Chat
                        </Link>.
                      </p>
                      <p style={{ marginTop: '0.5rem', fontSize: '0.75rem', color: '#51646E' }}>
                        To protect other students who may be vulnerable, your post will not appear on the Peer Mirror.
                        But your voice matters and help is on the way.
                      </p>
                    </div>
                  ) : (
                    <div className="auto-reply-card">
                      <h4><i className="fas fa-heart"></i> Safe Space says</h4>
                      <p>{autoReplyData.autoReply}</p>
                    </div>
                  )}

                  {/* Contextual Resources from Resource Linker */}
                  {autoReplyData.contextualResources && autoReplyData.contextualResources.length > 0 && (
                    <div id="resourceLinkerSection" style={{ display: 'block', marginTop: '1rem' }}>
                      <div className={`resource-linker-panel ${energyScore >= 8 ? 'urgent' : ''}`}>
                        <div className={`resource-linker-header ${energyScore >= 8 ? 'urgent' : ''}`}>
                          <i className={`fas fa-${energyScore >= 8 ? 'exclamation-triangle' : 'hand-holding-heart'}`}></i>
                          <span>
                            {energyScore >= 8
                              ? 'We noticed your energy is high: here are some immediate support options:'
                              : 'Here are some resources that may help you right now:'}
                          </span>
                        </div>
                        <div className="resource-linker-grid">
                          {autoReplyData.contextualResources.slice(0, 6).map((r, i) => renderResourceCard(r, r.id || i))}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Adaptive Calm-Down Kit Recommendation */}
                  {autoReplyData.calmDownKit && (
                    <div className="cdk-post-rx">
                      <div className="cdk-post-rx-body">
                        <div className="cdk-post-rx-eyebrow">
                          Recommended Calm-Down Intervention · {autoReplyData.calmDownKit.tierLabel || 'Adaptive Match'}
                        </div>
                        <div className="cdk-post-rx-title">
                          <i className={autoReplyData.calmDownKit.exercise?.icon || 'fas fa-spa'}></i>
                          <span>{autoReplyData.calmDownKit.exerciseTitle || 'Guided Calming Exercise'}</span>
                        </div>
                        <p className="cdk-post-rx-desc">
                          {autoReplyData.calmDownKit.rationale || 'Pause at your own pace if a guided exercise feels helpful right now.'}
                        </p>
                      </div>
                      <button
                        type="button"
                        className="cdk-outline-btn primary"
                        onClick={() => {
                          const rx = autoReplyData.calmDownKit;
                          const targetEx = rx.exercise
                            || kitExercises.find((e) => e.exerciseCode === rx.exerciseCode)
                            || kitExercises[0]
                            || FALLBACK_EXERCISES[0];
                          openExercise(targetEx, rx.sessionId || null);
                        }}
                      >
                        <span>Begin Exercise</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: Peer Mirror Feed */}
        {(activeTab === 'feed' || isProfessional) && (
          <div className="tab-panel active" id="panelFeed">

            {/* Professional Stream Header */}
            {isProfessional && (
              <div id="proFeedHeader" style={{ display: 'flex', marginBottom: '1.25rem', padding: '0.9rem 1.25rem', background: '#FFFFFF', border: '1px solid #E1E8EB', borderRadius: '0.85rem', boxShadow: '0 2px 10px rgba(24,42,52,0.03)', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  <div style={{ width: '2.25rem', height: '2.25rem', borderRadius: '0.6rem', background: '#F4F7F7', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#243E4C', fontSize: '1rem' }}>
                    <i className="fas fa-users-viewfinder"></i>
                  </div>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '0.95rem', color: '#182A34' }}>Student Sentiment Stream</div>
                    <div style={{ fontSize: '0.78rem', color: '#51646E' }}>Real-time anonymous expressions &amp; emotional check-ins across campus</div>
                  </div>
                </div>
                <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#243E4C', background: '#F4F7F7', padding: '0.25rem 0.65rem', borderRadius: '0.35rem', border: '1px solid #E1E8EB', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                  <i className="fas fa-eye" style={{ color: '#243E4C' }}></i> Observational Stream
                </span>
              </div>
            )}

            {/* Feed Controls */}
            <div className="feed-controls">
              <div className="feed-emotion-pills" id="feedPills">
                <button
                  type="button"
                  className={`feed-pill ${feedEmotion === 'ALL' ? 'active' : ''}`}
                  onClick={() => setFeedEmotion('ALL')}
                >
                  All
                </button>
                {EMOTIONS.map((e) => (
                  <button
                    key={e.label}
                    type="button"
                    className={`feed-pill ${feedEmotion === e.label ? 'active' : ''}`}
                    onClick={() => setFeedEmotion(e.label)}
                  >
                    {e.label}
                  </button>
                ))}
              </div>
              <span style={{ fontSize: '0.72rem', color: '#728590' }} id="feedCount">
                {feedLoading ? 'Loading...' : `${feedTotalElements} post${feedTotalElements !== 1 ? 's' : ''}`}
              </span>
            </div>

            {/* Feed Cards Container */}
            <div id="feedContainer">
              {feedLoading && posts.filter(isSafeForPeerFeed).length === 0 ? (
                <div style={{ textAlign: 'center', padding: '3rem 1rem', color: '#51646E' }}>
                  <i className="fas fa-spinner fa-spin" style={{ fontSize: '1.8rem', marginBottom: '0.75rem' }}></i>
                  <p>Loading rants from the SafeSpace community...</p>
                </div>
              ) : posts.filter(isSafeForPeerFeed).length === 0 ? (
                <div className="feed-empty">
                  <i className="fas fa-leaf"></i>
                  <p>No posts yet. Be the first to share!</p>
                </div>
              ) : (
                posts.filter(isSafeForPeerFeed).map((post) => {
                  const initials = (post.pseudonym || 'AN').substring(0, 2).toUpperCase();
                  const timeAgo = getTimeAgo(post.createdAt);
                  const energyScoreVal = post.energyScore || 5;

                  return (
                    <div key={post.id} className="post-card">
                      <div className="post-header">
                        <div className="post-author">
                          <div className="post-avatar">{initials}</div>
                          <div>
                            <div className="post-name">{post.pseudonym}</div>
                            <div className="post-time">{timeAgo}</div>
                          </div>
                        </div>
                      </div>
                      <div className="post-body">{post.content}</div>
                      <div className="post-tags">
                        <span className="tag-emotion">
                          {post.emotionTag}
                        </span>
                        <span className="post-meta-dot">•</span>
                        <span className={`tag-energy ${getEnergyTagClass(energyScoreVal)}`}>
                          Intensity {energyScoreVal}/10
                        </span>
                      </div>
                      {post.autoReply && (
                        <div className="post-reply">
                          <strong>SafeSpace Support:</strong> {post.autoReply}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* Load More Button */}
            {feedPage + 1 < feedTotalPages && (
              <div className="load-more-wrap" id="loadMoreWrap" style={{ display: 'flex', justifyContent: 'center', margin: '1.5rem 0' }}>
                <button
                  type="button"
                  className="btn-load-more"
                  id="loadMoreBtn"
                  onClick={() => loadFeed(feedPage + 1, true)}
                >
                  <i className="fas fa-chevron-down"></i> Load more posts
                </button>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: My Posts */}
        {!isProfessional && activeTab === 'mine' && (
          <div className="tab-panel active" id="panelMine">
            {/* Sub-filter Bar */}
            <div className="my-posts-filter-bar">
              <button
                type="button"
                className={`my-posts-filter-pill ${myPostsFilter === 'ACTIVE' ? 'active' : ''}`}
                onClick={() => setMyPostsFilter('ACTIVE')}
              >
                Active Posts ({activeMyPosts.length})
              </button>
              <button
                type="button"
                className={`my-posts-filter-pill ${myPostsFilter === 'ARCHIVED' ? 'active' : ''}`}
                onClick={() => setMyPostsFilter('ARCHIVED')}
              >
                Archived ({archivedMyPosts.length})
              </button>
            </div>

            <div id="myPostsContainer">
              {myPostsLoading ? (
                <div style={{ textAlign: 'center', padding: '3rem 1rem', color: '#51646E' }}>
                  <i className="fas fa-spinner fa-spin" style={{ fontSize: '1.8rem', marginBottom: '0.75rem' }}></i>
                  <p>Loading your saved posts...</p>
                </div>
              ) : displayedMyPosts.length === 0 ? (
                <div className="my-posts-empty">
                  <i className={`fas ${myPostsFilter === 'ARCHIVED' ? 'fa-box-archive' : 'fa-inbox'}`}></i>
                  <p>
                    {myPostsFilter === 'ARCHIVED' ? (
                      <>You have no archived posts.<br />You can archive any post from the Active Posts tab.</>
                    ) : (
                      <>You haven't posted anything yet.<br />Share your thoughts in the <strong>Share</strong> tab.</>
                    )}
                  </p>
                </div>
              ) : (
                displayedMyPosts.map((post) => {
                  const initials = (post.pseudonym || 'AN').substring(0, 2).toUpperCase();
                  const timeAgo = getTimeAgo(post.createdAt);
                  const energyScoreVal = post.energyScore || 5;
                  const targetPostId = post.postId || post.id;
                  const isArchived = !!post.archived;

                  return (
                    <div key={post.id || post.postId} className={`post-card ${isArchived ? 'is-archived' : ''}`}>
                      <div className="post-header">
                        <div className="post-author">
                          <div className="post-avatar">{initials}</div>
                          <div className="post-author-meta">
                            <div className="post-name">{post.pseudonym}</div>
                            <div className="post-time">{timeAgo}</div>
                          </div>
                        </div>

                        {/* Top-Right Non-Overlapping Action Buttons */}
                        <div className="post-card-actions">
                          {isArchived ? (
                            <>
                              <button
                                type="button"
                                className="btn-post-action restore"
                                title="Restore to active posts"
                                aria-label="Restore post"
                                disabled={postActionLoadingId === `restore-${targetPostId}`}
                                onClick={() => handleRestorePost(targetPostId)}
                              >
                                {postActionLoadingId === `restore-${targetPostId}` ? (
                                  <i className="fas fa-spinner fa-spin"></i>
                                ) : (
                                  <i className="fas fa-rotate-left"></i>
                                )}
                              </button>
                              <button
                                type="button"
                                className="btn-post-action delete"
                                title="Permanently delete post"
                                aria-label="Delete post"
                                disabled={postActionLoadingId === `delete-${targetPostId}`}
                                onClick={() => openDeleteModal(post)}
                              >
                                <i className="fas fa-trash-alt"></i>
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                className="btn-post-action archive"
                                title="Archive this post"
                                aria-label="Archive post"
                                disabled={postActionLoadingId === `archive-${targetPostId}`}
                                onClick={() => handleArchivePost(targetPostId)}
                              >
                                {postActionLoadingId === `archive-${targetPostId}` ? (
                                  <i className="fas fa-spinner fa-spin"></i>
                                ) : (
                                  <i className="fas fa-box-archive"></i>
                                )}
                              </button>
                              <button
                                type="button"
                                className="btn-post-action delete"
                                title="Permanently delete post"
                                aria-label="Delete post"
                                disabled={postActionLoadingId === `delete-${targetPostId}`}
                                onClick={() => openDeleteModal(post)}
                              >
                                <i className="fas fa-trash-alt"></i>
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                      <div className="post-body">{post.content}</div>
                      <div className="post-tags">
                        <span className="tag-emotion">
                          {post.emotionTag}
                        </span>
                        <span className="post-meta-dot">•</span>
                        <span className={`tag-energy ${getEnergyTagClass(energyScoreVal)}`}>
                          Intensity {energyScoreVal}/10
                        </span>
                        {isArchived && (
                          <>
                            <span className="post-meta-dot">•</span>
                            <span className="tag-archived">Archived</span>
                          </>
                        )}
                      </div>
                      {post.autoReply && (
                        <div className="post-reply">
                          <strong>SafeSpace Support:</strong> {post.autoReply}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* TAB 4: Calm-Down Kit */}
        {!isProfessional && activeTab === 'calm' && (
          <div className="tab-panel active" id="panelCalm">
            <div className="cdk-panel-shell">
              {/* Editorial Header & Progressive Disclosure Controls */}
              <div className="cdk-panel-header">
                <div className="cdk-panel-heading">
                  <h2>Calm-Down Kit</h2>
                  <p>
                    Counselor-curated self-regulation exercises tailored to your comfort pace and current check-in ({selectedEmotion}, Intensity {energyScore}/10).
                  </p>
                </div>
                <div className="cdk-panel-links">
                  <button
                    type="button"
                    className={`cdk-text-toggle ${prefsOpen ? 'active' : ''}`}
                    onClick={() => {
                      setPrefsOpen((v) => !v);
                      if (!prefsOpen) setJournalDrawerOpen(false);
                    }}
                  >
                    <i className="fas fa-sliders"></i>
                    <span>Comfort Preferences</span>
                  </button>
                  <button
                    type="button"
                    className={`cdk-text-toggle ${journalDrawerOpen ? 'active' : ''}`}
                    onClick={() => {
                      setJournalDrawerOpen((v) => !v);
                      if (!journalDrawerOpen) setPrefsOpen(false);
                    }}
                  >
                    <i className="fas fa-book"></i>
                    <span>Private Journal ({journalHistory.length})</span>
                  </button>
                </div>
              </div>

              {/* Asynchronous Care Package Notice (if sent by Counseling Staff after declined outreach) */}
              {counselorCarePackages
                .filter((cp) => cp && cp.sessionId && !dismissedCareIds.includes(cp.sessionId))
                .slice(0, 1)
                .map((cp) => {
                  const matchedEx = kitExercises.find(
                    (ex) => ex.exerciseCode === cp.carePackageExerciseCode
                  ) || kitExercises[0];
                  return (
                    <div key={cp.sessionId} className="cdk-care-package-card" role="region" aria-label="Self-guided care note">
                      <div className="cdk-care-package-top">
                        <div>
                          <div className="cdk-care-package-kicker">
                            Self-Guided Care Note from {cp.carePackageSentBy || cp.professionalName || 'Counseling Staff'} • No reply required
                          </div>
                          <p className="cdk-care-package-note">
                            {cp.carePackageNote || 'Your space is respected. You can try this self-guided exercise at your own pace whenever helpful.'}
                          </p>
                          {cp.carePackageWalkInInfo && (
                            <div className="cdk-care-package-walkin">
                              <strong>Offline / Walk-In Option:</strong> {cp.carePackageWalkInInfo}
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          className="cdk-care-package-dismiss"
                          onClick={() => handleDismissCarePackage(cp.sessionId)}
                          title="Dismiss note"
                        >
                          Dismiss
                        </button>
                      </div>
                      <div className="cdk-care-package-actions">
                        {matchedEx && (
                          <button
                            type="button"
                            className="cdk-btn-primary"
                            onClick={() => openExercise(matchedEx)}
                          >
                            Start {cp.carePackageExerciseTitle || matchedEx.title}
                          </button>
                        )}
                        <button
                          type="button"
                          className="cdk-btn-outline"
                          onClick={() => handleSwitchTab('resources')}
                        >
                          View Support Directory
                        </button>
                        <button
                          type="button"
                          className="cdk-btn-outline"
                          onClick={() => navigate(`/anon-chat?session=${encodeURIComponent(cp.sessionId)}`)}
                        >
                          View Full Note
                        </button>
                      </div>
                    </div>
                  );
                })}

              {/* Expandable Student Comfort Preferences */}
              {prefsOpen && (
                <div className="cdk-drawer-panel" role="region" aria-label="Comfort preferences">
                  <div className="cdk-pref-grid">
                    <div className="cdk-pref-block">
                      <span className="cdk-pref-label">Breathing Pace</span>
                      <div className="cdk-pace-options">
                        {[
                          { id: 'GENTLE', label: 'Gentle (shorter)' },
                          { id: 'STANDARD', label: 'Standard' },
                          { id: 'SLOW', label: 'Slow (deeper exhale)' }
                        ].map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            className={`cdk-choice-btn ${kitPreferences.preferredPace === p.id ? 'active' : ''}`}
                            onClick={() => handleUpdatePreference({ preferredPace: p.id })}
                          >
                            {p.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="cdk-pref-block">
                      <span className="cdk-pref-label">Preferred Modality</span>
                      <select
                        className="cdk-clean-select"
                        value={kitPreferences.preferredModality}
                        onChange={(e) => handleUpdatePreference({ preferredModality: e.target.value })}
                      >
                        <option value="ANY">No preference (match automatically)</option>
                        <option value="BREATHING">Breathing Pacer</option>
                        <option value="GROUNDING">Sensory Grounding</option>
                        <option value="MUSCLE">Muscle Relaxation</option>
                        <option value="JOURNAL">Reflective Journal</option>
                        <option value="AFFIRMATION">Affirmation Prompts</option>
                      </select>
                    </div>
                  </div>

                  <label className="cdk-comfort-check">
                    <input
                      type="checkbox"
                      checked={kitPreferences.skipBreathHold}
                      onChange={(e) => handleUpdatePreference({ skipBreathHold: e.target.checked })}
                    />
                    <span>
                      Skip breath-hold phases during breathing exercises (recommended if holding your breath feels uncomfortable).
                    </span>
                  </label>
                </div>
              )}

              {/* Expandable Private Journal Reflections */}
              {journalDrawerOpen && (
                <div className="cdk-drawer-panel" role="region" aria-label="Private journal entries">
                  <div className="cdk-privacy-line">
                    Confidentiality notice: journal reflections are stored strictly under your account. Counseling staff and peers cannot view them, and you may erase any entry permanently.
                  </div>

                  {journalHistory.length === 0 ? (
                    <div className="cdk-empty-inline">
                      No saved reflections yet. Open a Reflective Journal exercise below to record private notes.
                    </div>
                  ) : (
                    <div className="cdk-journal-list">
                      {journalHistory.map((item) => (
                        <div key={item.id} className="cdk-journal-item">
                          <div className="cdk-journal-item-top">
                            <span className="cdk-journal-item-title">
                              {item.exerciseTitle || 'Reflective Journal'} · {getTimeAgo(item.createdAt)}
                            </span>
                            <button
                              type="button"
                              className="cdk-text-danger"
                              onClick={() => handleDeleteJournalItem(item.id)}
                            >
                              Delete
                            </button>
                          </div>
                          <div className="cdk-journal-item-lines">
                            {Array.isArray(item.entries) && item.entries.map((line, idx) => (
                              <div key={idx} className="cdk-journal-line">
                                <span className="cdk-journal-prompt">{idx + 1}. {line.prompt}:</span>{' '}
                                <span className="cdk-journal-response">{line.response}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Filter Tabs (Underline Text Only, Zero Capsules) */}
              <div className="cdk-filter-tabs" role="tablist" aria-label="Filter Calm-Down exercises">
                {[
                  { id: 'ALL', label: `All (${kitExercises.length})` },
                  { id: 'MATCHED', label: `Matched to ${selectedEmotion} (${kitExercises.filter(isContextualMatch).length})` },
                  { id: 'SAVED', label: `Saved (${(kitPreferences.pinnedExerciseCodes || []).length})` },
                  { id: 'BREATHING', label: 'Breathing' },
                  { id: 'GROUNDING', label: 'Grounding' },
                  { id: 'MUSCLE', label: 'Muscle' },
                  { id: 'JOURNAL', label: 'Journal' },
                  { id: 'AFFIRMATION', label: 'Affirmations' }
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    role="tab"
                    aria-selected={kitFilter === f.id}
                    className={`cdk-filter-tab ${kitFilter === f.id ? 'active' : ''}`}
                    onClick={() => setKitFilter(f.id)}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              {/* Dynamic Exercises Grid */}
              {kitLoading && kitExercises.length === 0 ? (
                <div className="cdk-empty-state">Loading interventions...</div>
              ) : displayedExercises.length === 0 ? (
                <div className="cdk-empty-state">
                  No exercises match this filter yet. Switch to All to view the full Calm-Down Kit.
                </div>
              ) : (
                <div className="kit-grid">
                  {displayedExercises.map((ex) => {
                    const phases = ex.modality === 'BREATHING'
                      ? buildBreathingPhases(ex, kitPreferences.preferredPace, kitPreferences.skipBreathHold)
                      : [];
                    const specLine = ex.modality === 'BREATHING'
                      ? `${phases.map((p) => `${p.duration}s ${p.name.toLowerCase()}`).join(' / ')} · ${ex.recommendedCycles || 4} cycles`
                      : `${Array.isArray(ex.steps) ? ex.steps.length : 0} guided ${ex.modality === 'JOURNAL' || ex.modality === 'AFFIRMATION' ? 'prompts' : 'steps'}`;

                    return (
                      <div
                        key={ex.exerciseCode || ex.id}
                        className="kit-card"
                        onClick={() => openExercise(ex)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            openExercise(ex);
                          }
                        }}
                      >
                        <div className="kit-card-eyebrow-row">
                          <div className="kit-card-meta">
                            <span>{KIT_MODALITY_LABELS[ex.modality] || ex.modality}</span>
                            <span className="cdk-sep">·</span>
                            <span>Intensity {ex.minEnergy}–{ex.maxEnergy}</span>
                            {ex.matched && (
                              <>
                                <span className="cdk-sep">·</span>
                                <span className="kit-meta-strong">Matched</span>
                              </>
                            )}
                          </div>
                          <button
                            type="button"
                            className={`kit-pin-btn ${ex.pinned ? 'pinned' : ''}`}
                            onClick={(e) => handleTogglePinExercise(e, ex.exerciseCode)}
                            title={ex.pinned ? 'Remove from saved kit' : 'Save to your kit'}
                          >
                            <i className={`${ex.pinned ? 'fas' : 'far'} fa-bookmark`}></i>
                            <span>{ex.pinned ? 'Saved' : 'Save'}</span>
                          </button>
                        </div>

                        <div className="kit-card-title-line">
                          <i className={`${ex.icon || 'fas fa-spa'} kit-bare-icon`}></i>
                          <h4>{ex.title}</h4>
                        </div>

                        <p className="kit-card-sub">{ex.subtitle}</p>

                        <div className="kit-card-footer">
                          <span className="kit-card-spec">{specLine}</span>
                          <span className="kit-card-cta">Begin →</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 5: Resources */}
        {!isProfessional && activeTab === 'resources' && (
          <div className="tab-panel active" id="panelResources">
            <div className="resources-browser-card">
              <h2><i className="fas fa-hand-holding-heart"></i> Wellness Resources</h2>
              <p className="resources-subtitle">Support resources available to you: hotlines, campus services, and professional support.</p>

              {resourcesLoading ? (
                <div id="studentResourceEmpty" style={{ textAlign: 'center', padding: '2rem', color: '#728590' }}>
                  <i className="fas fa-spinner fa-spin" style={{ fontSize: '1.5rem' }}></i>
                  <p style={{ marginTop: '0.5rem' }}>Loading resources...</p>
                </div>
              ) : resources.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '2rem', color: '#728590' }}>
                  <i className="fas fa-box-open" style={{ fontSize: '1.5rem' }}></i>
                  <p style={{ marginTop: '0.5rem' }}>No resources available at this time.</p>
                </div>
              ) : (
                <div id="studentResourceGrid" style={{ display: 'grid', gap: '0.75rem', marginTop: '1rem' }}>
                  {[...resources]
                    .sort((a, b) => {
                      const aIsCrisis = Boolean(a.crisisOnly || (a.title && a.title.toLowerCase().includes('crisis text line')));
                      const bIsCrisis = Boolean(b.crisisOnly || (b.title && b.title.toLowerCase().includes('crisis text line')));
                      if (aIsCrisis && !bIsCrisis) return -1;
                      if (!aIsCrisis && bIsCrisis) return 1;

                      const pA = a.priority !== undefined && a.priority !== null ? a.priority : 999;
                      const pB = b.priority !== undefined && b.priority !== null ? b.priority : 999;
                      if (pA !== pB) return pA - pB;

                      return (a.title || '').localeCompare(b.title || '');
                    })
                    .map((res, i) => renderResourceCard(res, res.id || i))}
                </div>
              )}
            </div>
          </div>
        )}

      </div>

      {/* ══════════════════════════════════════════════ */}
      {/* CALM-DOWN KIT MODAL (Portaled to root) */}
      {/* ══════════════════════════════════════════════ */}
      {kitModalOpen && activeExercise && createPortal(
        <div
          className="kit-modal-overlay active"
          id="kitModalOverlay"
          onClick={(e) => {
            if (e.target.id === 'kitModalOverlay') closeKit(false);
          }}
        >
          <div className="kit-modal" id="kitModal" role="dialog" aria-modal="true" aria-labelledby="kitModalTitle">
            <div className="kit-modal-header">
              <div className="kit-modal-header-info">
                <i className={`${activeExercise.icon || 'fas fa-spa'} kit-modal-bare-icon`} id="kitModalIcon"></i>
                <div>
                  <h3 id="kitModalTitle">{activeExercise.title}</h3>
                  <p id="kitModalSubtitle">{activeExercise.subtitle}</p>
                </div>
              </div>
              <button className="kit-modal-close" onClick={() => closeKit(false)} aria-label="Close exercise">
                <i className="fas fa-xmark"></i>
              </button>
            </div>

            <div className="kit-modal-body" id="kitModalBody">
              {/* 1. Dynamic Breathing Pacer UI */}
              {activeExercise.modality === 'BREATHING' && activeBreathingPhases.length > 0 && (() => {
                const currentPhase = activeBreathingPhases[kitStep] || activeBreathingPhases[0];
                return (
                  <div className="breathing-content-box">
                    <div className="breathing-sphere-wrap">
                      <div className="breathing-ring-outer"></div>
                      <div className={`breathing-sphere ${currentPhase.phaseClass}`} id="breathingSphere">
                        <span className="breathing-count" id="breathingCount">{kitCountdown}</span>
                        <span className="breathing-label" id="breathingSphereLabel">{currentPhase.sphereText}</span>
                      </div>
                    </div>

                    <div className="kit-phase-instruction" id="breathingPhaseName">{currentPhase.name}</div>
                    <div className="kit-phase-sub" id="breathingPhaseSub">{currentPhase.sub}</div>

                    <div className="cdk-cycle-line" id="breathingCycleCounter">
                      Cycle {breathingCycle} of {activeExercise.recommendedCycles || 4} · Pace: {kitPreferences.preferredPace.toLowerCase()}
                    </div>

                    <div className="box-phases-bar" style={{ gridTemplateColumns: `repeat(${activeBreathingPhases.length}, 1fr)` }}>
                      {activeBreathingPhases.map((phase, idx) => (
                        <button
                          key={idx}
                          type="button"
                          className={`box-phase-chip ${kitStep === idx ? 'active' : ''}`}
                          onClick={() => handleSelectBreathingPhase(idx)}
                        >
                          {phase.name} {phase.duration}s
                        </button>
                      ))}
                    </div>

                    {/* Inline Trauma-Informed Comfort Controls */}
                    <div className="cdk-modal-inline-prefs">
                      <div className="cdk-inline-pace-group">
                        <span>Pace:</span>
                        {['GENTLE', 'STANDARD', 'SLOW'].map((p) => (
                          <button
                            key={p}
                            type="button"
                            className={`cdk-inline-link ${kitPreferences.preferredPace === p ? 'active' : ''}`}
                            onClick={() => handleUpdatePreference({ preferredPace: p })}
                          >
                            {p.charAt(0) + p.slice(1).toLowerCase()}
                          </button>
                        ))}
                      </div>
                      {activeExercise.allowSkipHold !== false && (
                        <label className="cdk-inline-skip-hold">
                          <input
                            type="checkbox"
                            checked={kitPreferences.skipBreathHold}
                            onChange={(e) => handleUpdatePreference({ skipBreathHold: e.target.checked })}
                          />
                          <span>Skip hold phases</span>
                        </label>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* 2. Dynamic Sensory Grounding UI */}
              {activeExercise.modality === 'GROUNDING' && (() => {
                const steps = Array.isArray(activeExercise.steps) && activeExercise.steps.length > 0
                  ? activeExercise.steps
                  : FALLBACK_EXERCISES[0].steps;
                const current = steps[kitStep] || steps[0];
                const items = Array.isArray(current.items) ? current.items : [];

                return (
                  <div className="grounding-content-box">
                    <div className="grounding-step-tabs" role="tablist" aria-label="Grounding steps">
                      {steps.map((d, idx) => (
                        <button
                          key={idx}
                          type="button"
                          className={`grounding-step-tab ${idx === kitStep ? 'active' : idx < kitStep ? 'completed' : ''}`}
                          onClick={() => setKitStep(idx)}
                          aria-label={`Step ${idx + 1}: ${d.prompt}`}
                        >
                          <span className="grounding-tab-count">{d.count}</span>
                          <span className="grounding-tab-sense">{d.sense}</span>
                        </button>
                      ))}
                    </div>

                    <div className="grounding-header-box">
                      <h4 className="grounding-header-title">{current.prompt}</h4>
                      <p className="grounding-header-desc">{current.desc || current.instruction}</p>
                    </div>

                    <div className="grounding-items-list">
                      {items.map((itemText, i) => {
                        const key = `${kitStep}-${i}`;
                        const isChecked = Boolean(groundingChecks[key]);

                        return (
                          <div
                            key={i}
                            className={`grounding-item-card ${isChecked ? 'checked' : ''}`}
                            onClick={() => setGroundingChecks((prev) => ({ ...prev, [key]: !prev[key] }))}
                            role="checkbox"
                            aria-checked={isChecked}
                            tabIndex={0}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                setGroundingChecks((prev) => ({ ...prev, [key]: !prev[key] }));
                              }
                            }}
                          >
                            <i className={isChecked ? 'fas fa-check' : 'far fa-square'}></i>
                            <span>{itemText}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}

              {/* 3. Dynamic Progressive Muscle Relaxation UI */}
              {activeExercise.modality === 'MUSCLE' && (() => {
                const steps = Array.isArray(activeExercise.steps) && activeExercise.steps.length > 0
                  ? activeExercise.steps
                  : FALLBACK_EXERCISES[2].steps;
                const current = steps[kitStep] || steps[0];

                return (
                  <div className="pmr-content-box">
                    <div className="pmr-step-tabs" role="tablist" aria-label="Muscle relaxation steps">
                      {steps.map((d, idx) => (
                        <button
                          key={idx}
                          type="button"
                          className={`pmr-step-tab ${idx === kitStep ? 'active' : idx < kitStep ? 'completed' : ''}`}
                          onClick={() => setKitStep(idx)}
                          aria-label={`Step ${idx + 1}: ${d.target}`}
                        >
                          {idx + 1}
                        </button>
                      ))}
                    </div>

                    <h4 className="pmr-step-title">
                      Step {kitStep + 1} of {steps.length}: {current.target}
                    </h4>

                    <div className="pmr-tense-card">
                      <strong>Gentle Tension ({current.tenseSeconds || 5}s):</strong> {current.tenseTip}
                    </div>

                    <div className="pmr-release-card">
                      <strong>Complete Release ({current.releaseSeconds || 10}s):</strong> {current.releaseTip}
                    </div>
                  </div>
                );
              })()}

              {/* 4. Dynamic Private Reflective Journal UI */}
              {activeExercise.modality === 'JOURNAL' && (() => {
                const steps = Array.isArray(activeExercise.steps) && activeExercise.steps.length > 0
                  ? activeExercise.steps
                  : FALLBACK_EXERCISES[3].steps;

                return (
                  <div className="journal-content-box">
                    <p className="journal-intro-text">
                      Private reflection: entries saved here belong solely to your account and are never visible to counseling staff or peers.
                    </p>

                    <div className="journal-inputs-group">
                      {steps.map((s, idx) => (
                        <div key={idx} className="cdk-journal-field-block">
                          <label className="cdk-journal-field-label" htmlFor={`journalField-${idx}`}>
                            {idx + 1}. {s.prompt}
                          </label>
                          <div className="journal-input-wrap">
                            <input
                              id={`journalField-${idx}`}
                              type="text"
                              className="journal-text-input"
                              placeholder={s.placeholder || 'Write a brief private note...'}
                              value={journalInputs[idx] || ''}
                              onChange={(e) => setJournalInputs((prev) => ({ ...prev, [idx]: e.target.value }))}
                            />
                          </div>
                        </div>
                      ))}
                    </div>

                    {journalSavedResult && (
                      <div className="journal-saved-alert">
                        <div>{journalSavedResult.message || activeExercise.completionMessage}</div>
                        {journalSavedResult.supportNotice && (
                          <div className="cdk-support-followup">
                            If things feel overwhelming right now, confidential support is available via{' '}
                            <Link to="/anon-chat" onClick={() => closeKit(true)}>Anonymous Chat</Link>
                            {Array.isArray(journalSavedResult.supportResources) && journalSavedResult.supportResources[0] && (
                              <> or {journalSavedResult.supportResources[0].label} ({journalSavedResult.supportResources[0].value})</>
                            )}.
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* 5. Dynamic Grounded Affirmations & Self-Check UI */}
              {activeExercise.modality === 'AFFIRMATION' && (() => {
                const steps = Array.isArray(activeExercise.steps) && activeExercise.steps.length > 0
                  ? activeExercise.steps
                  : FALLBACK_EXERCISES[4].steps;
                const current = steps[kitStep] || steps[0];

                return (
                  <div className="cdk-affirmation-box">
                    <div className="pmr-step-tabs" role="tablist" aria-label="Reflection prompts">
                      {steps.map((_, idx) => (
                        <button
                          key={idx}
                          type="button"
                          className={`pmr-step-tab ${idx === kitStep ? 'active' : idx < kitStep ? 'completed' : ''}`}
                          onClick={() => {
                            setKitStep(idx);
                            setAffirmationNote('');
                          }}
                        >
                          {idx + 1}
                        </button>
                      ))}
                    </div>

                    <blockquote className="cdk-affirmation-quote">
                      “{current.quote}”
                    </blockquote>

                    {current.prompt && (
                      <div className="cdk-affirmation-prompt-wrap">
                        <label htmlFor="affirmationScratch" className="cdk-journal-field-label">
                          Self-check: {current.prompt}
                        </label>
                        <div className="journal-input-wrap">
                          <input
                            id="affirmationScratch"
                            type="text"
                            className="journal-text-input"
                            placeholder="Optional quiet reflection (not stored)..."
                            value={affirmationNote}
                            onChange={(e) => setAffirmationNote(e.target.value)}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Non-Intrusive Session Check-In (Optional Autonomy) */}
              <div className="cdk-feedback-bar">
                <span className="cdk-feedback-label">How do you feel right now?</span>
                <div className="cdk-feedback-actions">
                  {[
                    { id: 'better', label: 'Steadier' },
                    { id: 'same', label: 'About the same' },
                    { id: 'worse', label: 'Still heavy' }
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      className={`cdk-inline-link ${sessionFeedback === opt.id ? 'active' : ''}`}
                      onClick={() => recordExerciseCompletion(opt.id)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                {sessionFeedback === 'worse' && (
                  <div className="cdk-support-followup">
                    You do not have to carry heavy moments alone. You can connect with a counselor in{' '}
                    <Link to="/anon-chat" onClick={() => closeKit(true)}>Anonymous Chat</Link> or browse{' '}
                    <button
                      type="button"
                      className="cdk-inline-link active"
                      onClick={() => {
                        closeKit(true);
                        handleSwitchTab('resources');
                      }}
                    >
                      Support Resources
                    </button>.
                  </div>
                )}
              </div>
            </div>

            <div className="kit-modal-footer" id="kitModalFooter">
              {activeExercise.modality === 'BREATHING' && (
                <>
                  <button type="button" className="btn-kit-secondary" onClick={() => closeKit(true)}>
                    Finish
                  </button>
                  <button type="button" className="btn-kit-primary" onClick={() => setIsKitPaused(!isKitPaused)}>
                    {isKitPaused ? 'Resume' : 'Pause'}
                  </button>
                </>
              )}

              {(activeExercise.modality === 'GROUNDING' || activeExercise.modality === 'MUSCLE' || activeExercise.modality === 'AFFIRMATION') && (() => {
                const totalSteps = Array.isArray(activeExercise.steps) && activeExercise.steps.length > 0
                  ? activeExercise.steps.length
                  : 5;
                return (
                  <>
                    <button
                      type="button"
                      className="btn-kit-secondary"
                      onClick={() => {
                        if (kitStep > 0) setKitStep(kitStep - 1);
                        else closeKit(false);
                      }}
                    >
                      {kitStep > 0 ? 'Previous' : 'Close'}
                    </button>
                    <button
                      type="button"
                      className="btn-kit-primary"
                      onClick={() => {
                        if (kitStep < totalSteps - 1) {
                          setKitStep(kitStep + 1);
                          setAffirmationNote('');
                        } else {
                          closeKit(true);
                        }
                      }}
                    >
                      {kitStep < totalSteps - 1 ? 'Next Step →' : 'Complete'}
                    </button>
                  </>
                );
              })()}

              {activeExercise.modality === 'JOURNAL' && (
                <>
                  <button type="button" className="btn-kit-secondary" onClick={() => closeKit(Boolean(journalSavedResult))}>
                    Close
                  </button>
                  <button
                    type="button"
                    className="btn-kit-primary"
                    disabled={journalSaving}
                    onClick={handleSaveJournal}
                  >
                    {journalSaving ? 'Saving...' : 'Save Private Reflection'}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Delete Post Confirmation Modal (Portaled) */}
      {deleteModal.open && createPortal(
        <div className="modal-backdrop active" id="deletePostModal">
          <div className="modal-box delete-modal-box">
            <div className="delete-modal-icon">
              <i className="fas fa-triangle-exclamation"></i>
            </div>
            <h3 style={{ margin: '0 0 0.5rem', color: '#182A34', fontSize: '1.15rem' }}>
              Permanently Delete Post?
            </h3>
            <p className="delete-modal-desc">
              Are you sure you want to delete this post?
              {deleteModal.content && (
                <span style={{ display: 'block', fontStyle: 'italic', color: '#51646E', marginTop: '0.4rem' }}>
                  "{deleteModal.content}"
                </span>
              )}
            </p>
            <div className="delete-modal-warning">
              <i className="fas fa-info-circle"></i>
              <span>
                This action cannot be undone. This reflection will be permanently erased from your safe space account.
              </span>
            </div>
            <div className="modal-btns">
              <button
                type="button"
                className="cancel"
                onClick={closeDeleteModal}
                disabled={!!postActionLoadingId}
              >
                Cancel
              </button>
              <button
                type="button"
                className="confirm delete-confirm-btn"
                onClick={handleConfirmDelete}
                disabled={!!postActionLoadingId}
              >
                {postActionLoadingId?.startsWith('delete-') ? (
                  <><i className="fas fa-spinner fa-spin"></i> Deleting...</>
                ) : (
                  <><i className="fas fa-trash-alt"></i> Delete Permanently</>
                )}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
