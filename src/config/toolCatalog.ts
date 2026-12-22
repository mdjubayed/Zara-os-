export interface ToolCategoryItem {
  id: string;
  name: string;
  nameBn: string;
  toolCount: number;
  defaultEnabled: boolean;
  examples: string[];
}

export const TOOL_CATEGORIES_25: ToolCategoryItem[] = [
  { id: 'sys_control', name: 'OS & Process Control', nameBn: 'ওএস ও প্রসেস কন্ট্রোল', toolCount: 36, defaultEnabled: true, examples: ['Launch Apps', 'Tasklist', 'Kill PID', 'Lock Screen'] },
  { id: 'gui_auto', name: 'Mouse & Keyboard GUI', nameBn: 'মাউস ও কীবোর্ড অটো', toolCount: 34, defaultEnabled: true, examples: ['Mouse Click/Move', 'Type Text', 'Hotkeys', 'Scroll'] },
  { id: 'files_excel', name: 'File System & Excel', nameBn: 'ফাইল ও এক্সেল', toolCount: 38, defaultEnabled: true, examples: ['Read/Write Files', 'List Dir', 'Build .xlsx', 'CSV Export'] },
  { id: 'browser_mv3', name: 'Browser & Chrome MV3', nameBn: 'ব্রাউজার ও ক্রোম ব্রিজ', toolCount: 32, defaultEnabled: true, examples: ['Tab Control', 'YouTube Play/Pause', 'DOM Click', 'Open URL'] },
  { id: 'shell_exec', name: 'Terminal & Shell', nameBn: 'টার্মিনাল ও শেল', toolCount: 30, defaultEnabled: true, examples: ['PowerShell', 'CMD', 'Bash', 'Live Logs'] },
  { id: 'python_eval', name: 'Python Automation', nameBn: 'পাইথন অটোমেশন', toolCount: 32, defaultEnabled: true, examples: ['Run Python Code', 'System Telemetry', 'Script Runner'] },
  { id: 'web_research', name: 'Web Search & Research', nameBn: 'ওয়েব সার্চ ও রিসার্চ', toolCount: 34, defaultEnabled: true, examples: ['Live Search', 'Source Citations', 'Competitor Brief'] },
  { id: 'memory_3d', name: '3D Memory & Synapses', nameBn: '৩ডি মেমোরি ও সিনাপ্স', toolCount: 28, defaultEnabled: true, examples: ['Recall Facts', 'Save Fact', 'Cluster Map', 'JSON Backup'] },
  { id: 'jobs_persist', name: 'Persistent Long Jobs', nameBn: 'লং-রানিং জবস', toolCount: 30, defaultEnabled: true, examples: ['Pause/Resume', 'Ask User Question', 'Checkpoint State'] },
  { id: 'macro_rec', name: 'Macro Recording', nameBn: 'ম্যাক্রো রেকর্ডিং', toolCount: 26, defaultEnabled: true, examples: ['Record Actions', 'Voice Replay', 'Step Editor'] },
  { id: 'multi_core', name: 'Multi-Assistant Team', nameBn: 'মাল্টি-অ্যাসিস্ট্যান্ট টিম', toolCount: 30, defaultEnabled: true, examples: ['Zara', 'Jarvis', 'Friday', 'Venom', 'Ultron'] },
  { id: 'voice_wake', name: 'Voice & Wake Engine', nameBn: 'ভয়েস ও ওয়েক ইঞ্জিন', toolCount: 32, defaultEnabled: true, examples: ['Global Wake Word', 'Hands-Free Speech', 'Signature TTS'] },
  { id: 'vision_cam', name: 'Screen & Camera Vision', nameBn: 'স্ক্রিন ও ক্যামেরা ভিশন', toolCount: 30, defaultEnabled: true, examples: ['Desktop Shot', 'Screen Share', 'Camera Frame'] },
  { id: 'yt_creator', name: 'YouTube & Creator Suite', nameBn: 'ইউটিউব ও ক্রিয়েটর স্যুইট', toolCount: 34, defaultEnabled: true, examples: ['Screen Recorder', 'SEO Tags/Titles', 'Upload Pack'] },
  { id: 'game_cast', name: 'Live Game Commentary', nameBn: 'লাইভ গেম কমেন্ট্রি', toolCount: 24, defaultEnabled: true, examples: ['BGMI/Free Fire Cast', 'Live TTS Hype', 'Frame Analysis'] },
  { id: 'photo_studio', name: 'Photo & Social Studio', nameBn: 'ফটো ও সোশ্যাল স্টুডিও', toolCount: 32, defaultEnabled: true, examples: ['Poster/Thumbnail Builder', 'Image Filters', 'Post Captions'] },
  { id: 'expense_ledger', name: 'Expenses & Receipts', nameBn: 'খরচ ও রিসিপ্ট স্ক্যানার', toolCount: 28, defaultEnabled: true, examples: ['AI Receipt OCR', 'Monthly Ledger', 'CSV Report'] },
  { id: 'sites_deploy', name: 'Sites Studio & Deploy', nameBn: 'সাইট স্টুডিও ও ডিপ্লয়', toolCount: 32, defaultEnabled: true, examples: ['Voice-to-Website', 'HTML/CSS Preview', 'Export'] },
  { id: 'biz_crm', name: 'Business CRM & Udhar', nameBn: 'বিজনেস সিআরএম ও বাকি', toolCount: 34, defaultEnabled: true, examples: ['Leads', 'Orders', 'Baki Ledger', 'Campaigns'] },
  { id: 'comms_tg', name: 'Telegram & Messaging', nameBn: 'টেলিগ্রাম ও মেসেজিং', toolCount: 28, defaultEnabled: true, examples: ['Bot Relay', 'Auto-Reply', 'Drafts'] },
  { id: 'self_skills', name: 'Self-Writing Skills', nameBn: 'নিজেই স্কিল তৈরি', toolCount: 30, defaultEnabled: true, examples: ['Generate Tool Code', 'Sandbox Test', 'Save & Run'] },
  { id: 'mcp_links', name: 'MCP & Custom APIs', nameBn: 'এমসিপি ও কাস্টম এপিআই', toolCount: 32, defaultEnabled: true, examples: ['18 AI Providers', 'Auto-Failover', 'Webhook/REST'] },
  { id: 'ui_control', name: 'Internal UI Automation', nameBn: 'অ্যাপ ইউআই অটোমেশন', toolCount: 25, defaultEnabled: true, examples: ['Click Any Icon', 'Switch Tabs', 'Toggle Settings'] },
  { id: 'sec_guard', name: 'Guardian & Privacy', nameBn: 'সিকিউরিটি ও গার্ডিয়ান', toolCount: 26, defaultEnabled: true, examples: ['Confirm Gates', 'Incognito Mode', 'Echo Guard'] },
  { id: 'iot_bridge', name: 'Phone QR & IoT Relay', nameBn: 'ফোন কিউআর ও আইওটি রিলে', toolCount: 26, defaultEnabled: true, examples: ['QR Phone Sync', 'PWA Install', 'Device Bridge'] },
];

export const TOTAL_TOOL_COUNT = TOOL_CATEGORIES_25.reduce((sum, c) => sum + c.toolCount, 0);
