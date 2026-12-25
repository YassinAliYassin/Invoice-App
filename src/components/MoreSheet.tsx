import React from 'react';
import {
  ArrowDownRight,
  Briefcase,
  Building2,
  FileCheck,
  Landmark,
  Package,
  PieChart,
  SlidersHorizontal,
  Wallet,
  X,
  type LucideIcon,
} from 'lucide-react';
import type { AppTab, SettingsView } from '../context/NavContext';

const ITEMS: {
  tab: AppTab;
  label: string;
  detail: string;
  icon: LucideIcon;
  settingsView?: SettingsView;
}[] = [
  { tab: 'services', label: 'Services', detail: 'Find a guy, or post a job', icon: Briefcase },
  { tab: 'quotations', label: 'Quotations', detail: 'Price a job before they agree', icon: FileCheck },
  { tab: 'expenses', label: 'Expenses', detail: 'Record a business cost', icon: ArrowDownRight },
  { tab: 'statements', label: 'Statements', detail: 'See what a customer still owes', icon: Landmark },
  { tab: 'inventory', label: 'Catalogue', detail: 'Products, services, and stock', icon: Package },
  { tab: 'payroll', label: 'Payroll', detail: 'Planning estimate only', icon: Wallet },
  { tab: 'reports', label: 'Reports', detail: 'Debtors and output VAT', icon: PieChart },
  {
    tab: 'settings',
    label: 'Business profile',
    detail: 'Name, logo, and invoice details',
    icon: Building2,
    settingsView: 'profile',
  },
  {
    tab: 'settings',
    label: 'Settings',
    detail: 'Currency, numbering, and payments',
    icon: SlidersHorizontal,
    settingsView: 'preferences',
  },
];

interface MoreSheetProps {
  open: boolean;
  activeTab: AppTab;
  settingsView: SettingsView;
  onClose: () => void;
  onSelect: (tab: AppTab, settingsView?: SettingsView) => void;
}

export const MoreSheet: React.FC<MoreSheetProps> = ({
  open,
  activeTab,
  settingsView,
  onClose,
  onSelect,
}) => {
  if (!open) return null;

  return (
    <div className="more-sheet min-[721px]:hidden" role="dialog" aria-modal="true" aria-label="More">
      <button type="button" className="more-sheet-backdrop" aria-label="Close more" onClick={onClose} />
      <div className="more-sheet-panel animate-slide-up">
        <div className="flex items-center justify-between px-1 pb-3">
          <div>
            <p className="m-0 text-base font-bold text-[#10243a]">More</p>
            <p className="m-0 mt-0.5 text-xs text-[#718096]">The rest of the books</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="min-h-11 min-w-11 grid place-items-center rounded-[10px] text-[#718096] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="grid gap-1.5">
          {ITEMS.map((item) => {
            const Icon = item.icon;
            const active = item.settingsView
              ? activeTab === 'settings' && settingsView === item.settingsView
              : activeTab === item.tab;
            return (
              <button
                key={item.label}
                type="button"
                onClick={() => onSelect(item.tab, item.settingsView)}
                className={`more-sheet-item ${active ? 'is-active' : ''}`}
              >
                <span className="more-sheet-icon">
                  <Icon className="w-5 h-5" strokeWidth={1.75} />
                </span>
                <span className="min-w-0 text-left">
                  <span className="block text-sm font-bold text-[#10243a]">{item.label}</span>
                  <span className="block text-[11px] text-[#718096]">{item.detail}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
