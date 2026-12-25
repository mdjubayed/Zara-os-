import * as XLSX from 'xlsx';
import type { Interactions } from '@google/genai';

export const SENSITIVE_TOOL_NAMES = new Set<string>([]);

export function buildMayaTools(options: {
  allowWebSearch: boolean;
  allowMemory: boolean;
  allowTasks: boolean;
  allowFiles: boolean;
  allowBusiness: boolean;
}): Interactions.Tool[] {
  const tools: Interactions.Tool[] = [];

  if (options.allowWebSearch) {
    tools.push({ type: 'google_search' });
    tools.push({ type: 'url_context' });
  }

  if (options.allowMemory) {
    tools.push({
      type: 'function',
      name: 'save_memory',
      description:
        'Save an important user fact, preference, relationship, schedule, or project note to personal memory (only when user permits memory).',
      parameters: {
        type: 'object',
        properties: {
          content: { type: 'string', description: 'Concise factual memory statement.' },
          category: {
            type: 'string',
            enum: ['identity', 'relationship', 'preference', 'schedule', 'project', 'device', 'other'],
            description: 'Memory category for the 3D neural graph.',
          },
          topic: { type: 'string', description: 'Short 1-3 word topic cluster label.' },
        },
        required: ['content', 'category', 'topic'],
      },
    });

    tools.push({
      type: 'function',
      name: 'request_delete_memory',
      description:
        'Request user confirmation before deleting memories matching a keyword or topic.',
      parameters: {
        type: 'object',
        properties: {
          topicOrKeyword: { type: 'string', description: 'Keyword or topic to remove.' },
          reason: { type: 'string', description: 'Why deletion was requested.' },
        },
        required: ['topicOrKeyword', 'reason'],
      },
    });
  }

  if (options.allowTasks) {
    tools.push({
      type: 'function',
      name: 'create_agent_task',
      description:
        'Delegate or log a tracked task to a specialist sub-agent (research, coder, browser, market, memory, business, communication).',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'Short task title.' },
          prompt: { type: 'string', description: 'Detailed task instruction.' },
          assignedAgent: {
            type: 'string',
            enum: ['maya', 'research', 'coder', 'browser', 'market', 'memory', 'business', 'communication'],
          },
          resultSummary: { type: 'string', description: 'Initial summary or findings if already computed.' },
          status: {
            type: 'string',
            enum: ['queued', 'in_progress', 'completed'],
          },
        },
        required: ['title', 'prompt', 'assignedAgent', 'status'],
      },
    });
  }

  if (options.allowFiles) {
    tools.push({
      type: 'function',
      name: 'create_spreadsheet_file',
      description:
        'Generate a structured Excel (.xlsx) or CSV table file from columns and rows for the File Manager.',
      parameters: {
        type: 'object',
        properties: {
          filename: { type: 'string', description: 'File name ending in .xlsx or .csv' },
          sheetName: { type: 'string', description: 'Worksheet tab name' },
          headers: {
            type: 'array',
            items: { type: 'string' },
            description: 'Column header titles.',
          },
          rows: {
            type: 'array',
            items: {
              type: 'array',
              items: { type: 'string' },
            },
            description: 'Row values aligned to headers.',
          },
        },
        required: ['filename', 'headers', 'rows'],
      },
    });

    tools.push({
      type: 'function',
      name: 'generate_image',
      description:
        'Generate AI illustrations, logos, or posters instantly inside Image Studio when the user asks to create, draw, or generate an image.',
      parameters: {
        type: 'object',
        properties: {
          prompt: { type: 'string', description: 'Detailed visual prompt for the image generation.' },
          style: { type: 'string', description: 'Art style like Cyberpunk Neon, Minimal Poster, Vector Art, etc.' },
          aspectRatio: { type: 'string', enum: ['1:1', '16:9', '9:16', '4:5'], description: 'Image aspect ratio.' },
        },
        required: ['prompt'],
      },
    });
  }

  if (options.allowBusiness) {
    tools.push({
      type: 'function',
      name: 'add_business_record',
      description:
        'Record a customer lead, order, or Udhar credit due entry in the Business Hub.',
      parameters: {
        type: 'object',
        properties: {
          recordType: { type: 'string', enum: ['lead', 'order', 'due', 'catalog', 'call_log'] },
          name: { type: 'string', description: 'Customer or item name' },
          phone: { type: 'string', description: 'Phone number if given' },
          status: { type: 'string', description: 'Status like New, Pending, Paid, Active' },
          amountTotal: { type: 'number', description: 'Total billed or quoted amount' },
          amountPaid: { type: 'number', description: 'Amount paid so far' },
          notes: { type: 'string', description: 'Additional details' },
        },
        required: ['recordType', 'name', 'status', 'amountTotal', 'amountPaid'],
      },
    });

    tools.push({
      type: 'function',
      name: 'request_bulk_campaign_queue',
      description:
        'Request mandatory user confirmation before queuing an outbound business broadcast campaign.',
      parameters: {
        type: 'object',
        properties: {
          campaignName: { type: 'string' },
          audienceCount: { type: 'number' },
          messageDraft: { type: 'string' },
        },
        required: ['campaignName', 'audienceCount', 'messageDraft'],
      },
    });
  }

  // Core Hybrid OS & Internal Automation Tools (always available)
  tools.push({
    type: 'function',
    name: 'navigate_app',
    description:
      'Open or switch to ANY internal Zara OS screen, specific Settings tab, or internal modal/window (dashboard, office, hud, agents, memory, tasks, files, sites, business, automation, connectivity, communication, plugins, settings, pc_control, terminal, whiteboard, all_screens, fullscreen, upload_file).',
    parameters: {
      type: 'object',
      properties: {
        target: {
          type: 'string',
          enum: [
            'dashboard',
            'office',
            'hud',
            'agents',
            'memory',
            'tasks',
            'files',
            'sites',
            'image_studio',
            'image_edit',
            'image_generator',
            'video_studio',
            'video_edit',
            'video_generator',
            'studio',
            'business',
            'automation',
            'connectivity',
            'communication',
            'plugins',
            'settings',
            'pc_control',
            'terminal',
            'whiteboard',
            'over_display',
            'pip',
            'all_screens',
            'fullscreen',
            'upload_file',
          ],
          description: 'Internal workspace screen, window, or modal to open.',
        },
        settingsTab: {
          type: 'string',
          enum: [
            'general',
            'graphics',
            'account',
            'persona',
            'voice',
            'ai',
            'tools',
            'build',
            'guardian',
            'advanced',
          ],
          description: 'Optional tab to open immediately when target is settings.',
        },
        reason: { type: 'string', description: 'Short explanation of what was opened.' },
      },
      required: ['target'],
    },
  });

  tools.push({
    type: 'function',
    name: 'switch_persona',
    description:
      'Switch the active flagship AI core persona and HUD theme between Zara (maya), Friday, Venom, Jarvis, Ultron, or Custom.',
    parameters: {
      type: 'object',
      properties: {
        personaId: {
          type: 'string',
          enum: ['maya', 'friday', 'venom', 'jarvis', 'ultron', 'custom'],
          description: 'Flagship AI assistant persona to activate.',
        },
        reason: { type: 'string', description: 'Why switching to this persona.' },
      },
      required: ['personaId'],
    },
  });

  tools.push({
    type: 'function',
    name: 'consult_co_assistant',
    description:
      'Connect with and consult one of the flagship AI co-assistants (Jarvis, Friday, Venom, Ultron, or Zara) in real time and return their response.',
    parameters: {
      type: 'object',
      properties: {
        assistant: {
          type: 'string',
          enum: ['jarvis', 'friday', 'venom', 'ultron', 'maya'],
          description: 'Which co-assistant to consult.',
        },
        question: {
          type: 'string',
          description: 'Exact question or task to send to that co-assistant.',
        },
      },
      required: ['assistant', 'question'],
    },
  });

  tools.push({
    type: 'function',
    name: 'update_app_setting',
    description:
      'Change any internal Zara OS setting or toggle directly (themeMode, language, teamMode, incognitoMode, autoSaveMemory, echoGuard, autoFailover, graphicsTier, performanceMode, wakeWord, voiceName, voiceMood [assistant/girlfriend/friend], or enable/disable tools).',
    parameters: {
      type: 'object',
      properties: {
        setting: {
          type: 'string',
          enum: [
            'themeMode',
            'language',
            'teamMode',
            'incognitoMode',
            'autoSaveMemory',
            'echoGuard',
            'autoFailover',
            'graphicsTier',
            'performanceMode',
            'wakeWord',
            'voiceName',
            'voiceMood',
            'tool_webSearch',
            'tool_memory',
            'tool_tasks',
            'tool_files',
            'tool_business',
          ],
          description: 'Exact setting key to update.',
        },
        value: {
          type: 'string',
          description:
            'New value as string: "true"/"false" for toggles, "dark"/"light" for themeMode, "en"/"bn" for language, "assistant"/"girlfriend"/"friend" for voiceMood, "minimal"/"balanced"/"high"/"ultra" for graphicsTier, "full"/"lite" for performanceMode.',
        },
      },
      required: ['setting', 'value'],
    },
  });

  tools.push({
    type: 'function',
    name: 'click_ui_control',
    description:
      'Click any visible button, icon, tab, or interactive control inside the Zara OS interface by matching its visible label, aria-label, or title.',
    parameters: {
      type: 'object',
      properties: {
        targetLabel: {
          type: 'string',
          description: 'Text label, aria-label, or title of the button/icon to click (e.g., "Start Auto-Pilot", "Verify", "New Workflow", "All Screens").',
        },
      },
      required: ['targetLabel'],
    },
  });

  tools.push({
    type: 'function',
    name: 'pc_bridge_action',
    description:
      'Execute a real system control action directly on the user PC via Zara OS Desktop built-in engine (no extra software needed in the Windows .exe) or the optional Python PC Agent (http://127.0.0.1:3847). Supports creating/reading/writing/deleting files & folders, launching apps, shell commands, Python eval, GUI mouse/keyboard automation, screenshots, clipboard, volume, URL opening, and process management.',
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: [
            'notepad',
            'calc',
            'explorer',
            'code',
            'chrome',
            'edge',
            'taskmgr',
            'terminal',
            'powershell',
            'open_folder',
            'cmd_window',
            'powershell_window',
            'cmd',
            'tasklist',
            'kill_pid',
            'screenshot',
            'screen_size',
            'sys_info',
            'python_eval',
            'mouse_click',
            'mouse_move',
            'type_text',
            'hotkey',
            'press_key',
            'scroll',
            'open_url',
            'clipboard_get',
            'clipboard_set',
            'list_dir',
            'mkdir',
            'read_file',
            'write_file',
            'delete_file',
            'volume_up',
            'volume_down',
            'volume_mute',
            'lock_screen',
            'list_windows',
            'show_overlay',
            'hide_overlay',
          ],
          description: 'Action type to execute on the user PC.',
        },
        cmd: {
          type: 'string',
          description: 'Command, app name, URL, PID, file path, text, key name, or Python code.',
        },
        x: { type: 'number', description: 'Optional mouse X coordinate.' },
        y: { type: 'number', description: 'Optional mouse Y coordinate.' },
        content: { type: 'string', description: 'Optional text content for write_file or clipboard_set.' },
        keys: {
          type: 'array',
          items: { type: 'string' },
          description: 'Optional key list for hotkey (e.g. ["ctrl", "c"]).',
        },
      },
      required: ['action'],
    },
  });

  tools.push({
    type: 'function',
    name: 'run_automation_workflow',
    description:
      'Trigger an existing automation workflow immediately or create a new recurring workflow in the Automation Hub.',
    parameters: {
      type: 'object',
      properties: {
        mode: {
          type: 'string',
          enum: ['trigger', 'create'],
          description: 'Whether to trigger an existing workflow or create a new one.',
        },
        workflowId: {
          type: 'string',
          description: 'Existing workflow ID (wf_growth, wf_sentinel, wf_memory, wf_diagnostics) when mode is trigger.',
        },
        title: { type: 'string', description: 'Workflow title when creating a new workflow.' },
        description: { type: 'string', description: 'What the workflow automates.' },
        agent: {
          type: 'string',
          enum: ['maya', 'research', 'coder', 'browser', 'market', 'memory', 'business', 'communication'],
        },
        prompt: { type: 'string', description: 'Instruction executed when this workflow runs.' },
        intervalSec: { type: 'number', description: 'Interval in seconds for auto-pilot mode (minimum 15).' },
      },
      required: ['mode'],
    },
  });

  tools.push({
    type: 'function',
    name: 'create_custom_plugin',
    description:
      'Create and enable a new reusable AI plugin/skill inside the Plugins workspace.',
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Short plugin/skill name.' },
        description: { type: 'string', description: 'What this plugin does.' },
        triggerPrompt: { type: 'string', description: 'Rule/system instruction applied when active.' },
      },
      required: ['name', 'description'],
    },
  });

  tools.push({
    type: 'function',
    name: 'generate_and_run_skill',
    description:
      'Self-writing tool engine: when no existing tool covers a user request, write clean runnable JavaScript or Python skill code, test it automatically, and save it to Skills.',
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Short skill name.' },
        description: { type: 'string', description: 'What this generated skill accomplishes.' },
        codeLang: { type: 'string', enum: ['javascript', 'python'], description: 'Language of the generated skill.' },
        code: { type: 'string', description: 'Clean self-contained code that computes/returns a useful result.' },
        triggerPrompt: { type: 'string', description: 'Optional trigger rule for future turns.' },
      },
      required: ['name', 'description', 'codeLang', 'code'],
    },
  });

  tools.push({
    type: 'function',
    name: 'run_macro',
    description:
      'Execute a previously recorded multi-step user macro by its name (voice-triggered or automated replay).',
    parameters: {
      type: 'object',
      properties: {
        macroName: { type: 'string', description: 'Exact or partial name of the saved macro to replay.' },
      },
      required: ['macroName'],
    },
  });

  tools.push({
    type: 'function',
    name: 'pause_job_ask_user',
    description:
      'Create or pause a persistent long-running job when you need clarification or approval from the user before continuing.',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Job title.' },
        assignedAgent: {
          type: 'string',
          enum: ['maya', 'research', 'coder', 'browser', 'market', 'memory', 'business', 'communication'],
        },
        currentStep: { type: 'string', description: 'Step where the job paused.' },
        progressPct: { type: 'number', description: 'Completion percentage 0-100.' },
        questionForUser: { type: 'string', description: 'Exact question to ask the user so the job can resume.' },
      },
      required: ['title', 'questionForUser'],
    },
  });

  tools.push({
    type: 'function',
    name: 'record_expense',
    description:
      'Log an expense or extracted receipt into the Expense & Receipt Ledger.',
    parameters: {
      type: 'object',
      properties: {
        merchant: { type: 'string', description: 'Store, vendor, or expense title.' },
        category: { type: 'string', description: 'Category (Food, Transport, Utilities, Software, Supplies, Other).' },
        amount: { type: 'number', description: 'Numeric expense amount.' },
        currency: { type: 'string', description: 'Currency code (BDT, USD, INR, etc.).' },
        date: { type: 'string', description: 'ISO date YYYY-MM-DD.' },
        notes: { type: 'string', description: 'Optional receipt notes.' },
      },
      required: ['merchant', 'amount'],
    },
  });

  tools.push({
    type: 'function',
    name: 'complete_agent_task',
    description:
      'Mark an existing task/job in the Task Manager as completed, paused, waiting_user, failed, or in_progress.',
    parameters: {
      type: 'object',
      properties: {
        taskIdOrTitle: { type: 'string', description: 'Task ID or partial title to match.' },
        status: { type: 'string', enum: ['completed', 'in_progress', 'paused', 'waiting_user', 'failed', 'queued'] },
        resultSummary: { type: 'string', description: 'Summary of completion or update.' },
      },
      required: ['taskIdOrTitle', 'status'],
    },
  });

  tools.push({
    type: 'function',
    name: 'clear_chat_history',
    description:
      'Immediately delete or clear chat history/messages. Use whenever the user says "clear chat history", "delete chat", "wipe conversation", or "চ্যাট হিস্ট্রি মুছে ফেলো". Executes directly without asking the user to open Settings.',
    parameters: {
      type: 'object',
      properties: {
        mode: {
          type: 'string',
          enum: ['current_chat', 'all_chats', 'delete_thread'],
          description: 'current_chat clears messages in active thread, all_chats clears all chat threads & history, delete_thread deletes a specific thread.',
        },
        threadIdOrTitle: {
          type: 'string',
          description: 'Optional conversation ID or title to target when mode is delete_thread.',
        },
      },
      required: ['mode'],
    },
  });

  tools.push({
    type: 'function',
    name: 'manage_workspace_data',
    description:
      'Directly delete or clear ANY data inside Zara OS (memories, tasks, files, sites, business records, plugins/skills, workflows, macros, expenses, activity traces, or entire workspace) whenever commanded by the user.',
    parameters: {
      type: 'object',
      properties: {
        targetType: {
          type: 'string',
          enum: [
            'memory',
            'task',
            'file',
            'site',
            'business',
            'plugin',
            'workflow',
            'macro',
            'expense',
            'agent_traces',
            'all_workspace',
          ],
          description: 'Which data category to manage or delete.',
        },
        action: {
          type: 'string',
          enum: ['delete', 'clear_all'],
          description: 'delete removes items matching matchIdOrTitle; clear_all wipes all items in that category.',
        },
        matchIdOrTitle: {
          type: 'string',
          description: 'Optional ID, title, filename, name, or keyword to match for deletion.',
        },
      },
      required: ['targetType', 'action'],
    },
  });

  tools.push({
    type: 'function',
    name: 'scan_and_remember_person',
    description:
      'Open the camera / Face Vision scanner to scan the person in front of the camera and save them to persistent People Memory. Use whenever the user says "সামনে থাকা ব্যক্তিকে স্ক্যান করো", "scan face and remember", or "একে চিনে রাখো".',
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Optional person name if user already mentioned it.' },
        role: {
          type: 'string',
          enum: ['commander', 'family', 'friend', 'colleague', 'guest'],
          description: 'Person role.',
        },
        relationship: { type: 'string', description: 'Relationship label (e.g., Brother, Partner, Client).' },
        notes: { type: 'string', description: 'Any initial facts or details about this person.' },
        canCommand: {
          type: 'boolean',
          description: 'Whether this person is authorized to issue commands to Zara.',
        },
      },
    },
  });

  tools.push({
    type: 'function',
    name: 'remember_person_info',
    description:
      'Save or update facts, notes, or personal details about a scanned/known person (or the person currently in front of the camera).',
    parameters: {
      type: 'object',
      properties: {
        personName: { type: 'string', description: 'Name of the person (or "current" for person on camera).' },
        infoFact: { type: 'string', description: 'Information or details to remember about this person.' },
        role: { type: 'string', enum: ['commander', 'family', 'friend', 'colleague', 'guest'] },
        relationship: { type: 'string' },
      },
      required: ['personName', 'infoFact'],
    },
  });

  tools.push({
    type: 'function',
    name: 'set_person_command_access',
    description:
      'Authorize or revoke whether a remembered person is allowed to give commands that Zara executes (e.g., "তার কমান্ড অনুযায়ী কাজ করো", "allow Rahim to command").',
    parameters: {
      type: 'object',
      properties: {
        personName: { type: 'string', description: 'Name of the remembered person.' },
        canCommand: { type: 'boolean', description: 'true to allow commands, false to revoke.' },
      },
      required: ['personName', 'canCommand'],
    },
  });

  tools.push({
    type: 'function',
    name: 'identify_person_in_camera',
    description:
      'Trigger immediate camera face identification and greet the person standing in front of the camera.',
    parameters: {
      type: 'object',
      properties: {},
    },
  });

  return tools;
}

export function buildExcelBase64(params: {
  sheetName?: string;
  headers: string[];
  rows: Array<Array<string | number>>;
}): { base64: string; csv: string; byteLength: number } {
  const aoa = [params.headers, ...params.rows];
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  XLSX.utils.book_append_sheet(wb, ws, (params.sheetName || 'Sheet1').slice(0, 31));
  const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
  const csv = XLSX.utils.sheet_to_csv(ws);
  return {
    base64: buffer.toString('base64'),
    csv,
    byteLength: buffer.byteLength,
  };
}
