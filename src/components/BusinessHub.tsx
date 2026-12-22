import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Briefcase,
  Check,
  MessageSquare,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import type { BusinessRecordItem, BusinessRecordType, LanguageCode } from '../types/maya';

interface BusinessHubProps {
  lang: LanguageCode;
  records: BusinessRecordItem[];
  onAddRecord: (
    input: Omit<BusinessRecordItem, 'id' | 'createdAtMs' | 'updatedAtMs'>
  ) => Promise<void>;
  onUpdateRecord: (
    id: string,
    updates: Partial<Pick<BusinessRecordItem, 'status' | 'amountPaid' | 'notes'>>
  ) => Promise<void>;
  onDeleteRecord: (id: string) => Promise<void>;
  onRequestCampaignQueue: (name: string, count: number, draft: string) => void;
}

const TABS: Array<{ id: 'overview' | BusinessRecordType; labelEn: string; labelBn: string }> = [
  { id: 'overview', labelEn: 'Overview', labelBn: 'ওভারভিউ' },
  { id: 'lead', labelEn: 'Leads', labelBn: 'লিডস' },
  { id: 'order', labelEn: 'Orders', labelBn: 'অর্ডার' },
  { id: 'due', labelEn: 'Udhar Ledger', labelBn: 'বাকি খাতা' },
  { id: 'catalog', labelEn: 'Price List', labelBn: 'মূল্য তালিকা' },
  { id: 'call_log', labelEn: 'Call Logs', labelBn: 'কল লগ' },
  { id: 'campaign', labelEn: 'Campaigns', labelBn: 'ক্যাম্পেইন' },
];

export const BusinessHub: React.FC<BusinessHubProps> = ({
  lang,
  records,
  onAddRecord,
  onUpdateRecord,
  onDeleteRecord,
  onRequestCampaignQueue,
}) => {
  const [activeTab, setActiveTab] = useState<'overview' | BusinessRecordType>('overview');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [amountTotal, setAmountTotal] = useState('');
  const [amountPaid, setAmountPaid] = useState('');
  const [notes, setNotes] = useState('');
  const [recordType, setRecordType] = useState<BusinessRecordType>('lead');
  const [saving, setSaving] = useState(false);

  const [campaignDraft, setCampaignDraft] = useState('');

  const metrics = useMemo(() => {
    const leads = records.filter((r) => r.recordType === 'lead').length;
    const orders = records.filter((r) => r.recordType === 'order').length;
    const totalReceivable = records
      .filter((r) => r.recordType === 'due' || r.recordType === 'order')
      .reduce((acc, r) => acc + Math.max(0, r.amountTotal - r.amountPaid), 0);
    const totalRevenue = records
      .filter((r) => r.recordType === 'due' || r.recordType === 'order')
      .reduce((acc, r) => acc + r.amountPaid, 0);
    return { leads, orders, totalReceivable, totalRevenue };
  }, [records]);

  const filtered = useMemo(() => {
    if (activeTab === 'overview') return records;
    return records.filter((r) => r.recordType === activeTab);
  }, [records, activeTab]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || saving) return;
    setSaving(true);
    try {
      const targetType = activeTab === 'overview' ? recordType : activeTab;
      await onAddRecord({
        recordType: targetType,
        name: name.trim(),
        phone: phone.trim() || undefined,
        status: targetType === 'due' ? 'Pending' : 'Active',
        amountTotal: Number(amountTotal) || 0,
        amountPaid: Number(amountPaid) || 0,
        notes: notes.trim() || undefined,
      });
      setName('');
      setPhone('');
      setAmountTotal('');
      setAmountPaid('');
      setNotes('');
    } finally {
      setSaving(false);
    }
  };

  const handleImportSpreadsheet = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const buffer = await file.arrayBuffer();
    const wb = XLSX.read(buffer);
    const sheet = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet);
    const targetType: BusinessRecordType = activeTab === 'catalog' ? 'catalog' : 'lead';
    for (const row of rows.slice(0, 20)) {
      const itemName = String(row.Name || row.name || row.Item || row.item || 'Imported Entry');
      const itemPhone = row.Phone || row.phone ? String(row.Phone || row.phone) : undefined;
      const price = Number(row.Price || row.price || row.Amount || row.amount || 0);
      await onAddRecord({
        recordType: targetType,
        name: itemName,
        phone: itemPhone,
        status: 'Imported',
        amountTotal: Number.isFinite(price) ? price : 0,
        amountPaid: 0,
      });
    }
    e.target.value = '';
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-black/10 dark:border-sky-500/20 bg-white dark:bg-[#0A101F] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold flex items-center gap-2">
              <Briefcase className="w-5 h-5 text-sky-400" />
              {lang === 'bn' ? 'জারা বিজনেস হাব' : 'Zara Business Operations Hub'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Manage customer leads, orders, Udhar credit ledger, price catalog, and bulk campaigns.
            </p>
          </div>

          <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5 text-xs font-medium">
            <Upload className="w-3.5 h-3.5" />
            Import CSV / Excel
            <input
              type="file"
              accept=".csv,.xlsx,.xls"
              onChange={handleImportSpreadsheet}
              className="hidden"
            />
          </label>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-black/10 dark:border-white/10">
          <div className="p-3 rounded-xl bg-black/[0.02] dark:bg-[#090B0F] border border-black/5 dark:border-white/5">
            <div className="text-xs text-slate-500 dark:text-slate-400">Active Leads</div>
            <div className="text-xl font-semibold font-mono tabular-nums mt-1">{metrics.leads}</div>
          </div>
          <div className="p-3 rounded-xl bg-black/[0.02] dark:bg-[#090B0F] border border-black/5 dark:border-white/5">
            <div className="text-xs text-slate-500 dark:text-slate-400">Orders</div>
            <div className="text-xl font-semibold font-mono tabular-nums mt-1">{metrics.orders}</div>
          </div>
          <div className="p-3 rounded-xl bg-black/[0.02] dark:bg-[#090B0F] border border-black/5 dark:border-white/5">
            <div className="text-xs text-slate-500 dark:text-slate-400">Collected</div>
            <div className="text-xl font-semibold font-mono tabular-nums text-emerald-500 mt-1">
              {metrics.totalRevenue.toLocaleString()}
            </div>
          </div>
          <div className="p-3 rounded-xl bg-black/[0.02] dark:bg-[#090B0F] border border-black/5 dark:border-white/5">
            <div className="text-xs text-slate-500 dark:text-slate-400">Udhar Due</div>
            <div className="text-xl font-semibold font-mono tabular-nums text-amber-500 mt-1">
              {metrics.totalReceivable.toLocaleString()}
            </div>
          </div>
        </div>

        {/* Section Tabs */}
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-black/5 dark:bg-white/5">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                activeTab === tab.id
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-500 dark:text-slate-400 hover:text-white'
              }`}
            >
              {lang === 'bn' ? tab.labelBn : tab.labelEn}
            </button>
          ))}
        </div>
      </div>

      {/* Add Entry Form */}
      <form
        onSubmit={handleAdd}
        className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#11151C] p-4 grid grid-cols-1 md:grid-cols-6 gap-2.5 items-end"
      >
        {activeTab === 'overview' && (
          <div>
            <label className="block text-xs text-slate-400 mb-1">Type</label>
            <select
              value={recordType}
              onChange={(e) => setRecordType(e.target.value as BusinessRecordType)}
              className="w-full px-3 py-2 rounded-lg border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#090B0F] text-sm"
            >
              <option value="lead">Lead</option>
              <option value="order">Order</option>
              <option value="due">Udhar Due</option>
              <option value="catalog">Catalog Item</option>
              <option value="call_log">Call Log</option>
            </select>
          </div>
        )}
        <div className={activeTab === 'overview' ? 'md:col-span-1' : 'md:col-span-2'}>
          <label className="block text-xs text-slate-400 mb-1">
            {activeTab === 'call_log' ? 'Caller / Contact' : 'Name / Item'}
          </label>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={activeTab === 'call_log' ? 'Caller name or summary' : 'Customer or item name'}
            className="w-full px-3 py-2 rounded-lg border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#090B0F] text-sm"
          />
        </div>
        <div>
          <label className="block text-xs text-slate-400 mb-1">Phone</label>
          <input
            type="text"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+880..."
            className="w-full px-3 py-2 rounded-lg border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#090B0F] text-sm"
          />
        </div>
        <div>
          <label className="block text-xs text-slate-400 mb-1">
            {activeTab === 'call_log' ? 'Duration (sec)' : 'Total'}
          </label>
          <input
            type="number"
            min={0}
            value={amountTotal}
            onChange={(e) => setAmountTotal(e.target.value)}
            placeholder="0"
            className="w-full px-3 py-2 rounded-lg border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#090B0F] text-sm font-mono tabular-nums"
          />
        </div>
        <div>
          <label className="block text-xs text-slate-400 mb-1">
            {activeTab === 'call_log' ? 'Notes' : 'Paid'}
          </label>
          {activeTab === 'call_log' ? (
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Call summary..."
              className="w-full px-3 py-2 rounded-lg border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#090B0F] text-sm"
            />
          ) : (
            <input
              type="number"
              min={0}
              value={amountPaid}
              onChange={(e) => setAmountPaid(e.target.value)}
              placeholder="0"
              className="w-full px-3 py-2 rounded-lg border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#090B0F] text-sm font-mono tabular-nums"
            />
          )}
        </div>
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium min-h-[38px]"
        >
          <Plus className="w-4 h-4" />
          Add
        </button>
      </form>

      {/* Campaign Confirmation Composer when on Campaign tab */}
      {activeTab === 'campaign' && (
        <div className="rounded-2xl border border-black/10 dark:border-sky-500/20 bg-white dark:bg-[#0A101F] p-4 space-y-3">
          <div className="text-sm font-semibold">Queue Outbound Broadcast (Confirmation Protected)</div>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={campaignDraft}
              onChange={(e) => setCampaignDraft(e.target.value)}
              placeholder="Write promotional or follow-up message draft..."
              className="flex-1 px-3 py-2 rounded-lg border border-black/10 dark:border-white/10 bg-slate-50 dark:bg-[#050811] text-sm"
            />
            <button
              type="button"
              onClick={() => {
                if (!campaignDraft.trim()) return;
                const leadCount = records.filter((r) => r.recordType === 'lead').length;
                onRequestCampaignQueue('Customer Follow-up', Math.max(1, leadCount), campaignDraft.trim());
                setCampaignDraft('');
              }}
              className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-medium shrink-0"
            >
              Queue Broadcast
            </button>
          </div>
        </div>
      )}

      {/* Records Data Table */}
      <div className="rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-[#11151C] overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-black/10 dark:border-white/10 text-slate-400">
            <tr>
              <th className="py-3 px-4 font-medium">Name / Item</th>
              <th className="py-3 px-4 font-medium">Type · Status</th>
              <th className="py-3 px-4 font-medium text-right">Total</th>
              <th className="py-3 px-4 font-medium text-right">Paid</th>
              <th className="py-3 px-4 font-medium text-right">Due</th>
              <th className="py-3 px-4 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-black/10 dark:divide-white/10">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-8 text-center text-slate-400 text-sm">
                  No records in this view yet. Add an entry above or import a CSV/Excel file.
                </td>
              </tr>
            ) : (
              filtered.map((rec) => {
                const due = Math.max(0, rec.amountTotal - rec.amountPaid);
                return (
                  <tr key={rec.id} className="hover:bg-black/[0.02] dark:hover:bg-white/[0.02]">
                    <td className="py-3 px-4">
                      <div className="font-medium text-sm">{rec.name}</div>
                      {rec.phone && (
                        <div className="text-slate-500 dark:text-slate-400 font-mono">
                          {rec.phone}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 capitalize text-slate-400">
                      {rec.recordType} · {rec.status}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {rec.amountTotal.toLocaleString()}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-500">
                      {rec.amountPaid.toLocaleString()}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-amber-500">
                      {due.toLocaleString()}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {due > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateRecord(rec.id, {
                                amountPaid: rec.amountTotal,
                                status: 'Settled',
                              })
                            }
                            title="Mark Paid"
                            className="p-1.5 rounded border border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/10"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {rec.phone && (
                          <a
                            href={`https://wa.me/${rec.phone.replace(/[^0-9]/g, '')}`}
                            target="_blank"
                            rel="noreferrer"
                            title="Open WhatsApp Draft"
                            className="p-1.5 rounded border border-white/10 text-slate-400 hover:text-white"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => onDeleteRecord(rec.id)}
                          className="p-1.5 text-slate-400 hover:text-rose-400"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
