import React from 'react';
import { FileSpreadsheet, LayoutGrid, MoreHorizontal, Plus, Users, type LucideIcon } from 'lucide-react';
import type { AppTab } from '../context/NavContext';

const PRIMARY: { id: AppTab; label: string; icon: LucideIcon }[] = [
  { id: 'analytics', label: 'Home', icon: LayoutGrid },
  { id: 'invoices', label: 'Invoices', icon: FileSpreadsheet },
  { id: 'clients', label: 'Customers', icon: Users },
];

const MORE_TABS: AppTab[] = [
  'services',
  'quotations',
  'expenses',
  'statements',
  'inventory',
  'payroll',
  'reports',
  'settings',
];

export function isMoreTab(tab: AppTab): boolean {
  return MORE_TABS.includes(tab);
}

interface MobileTabBarProps {
  activeTab: AppTab;
  moreOpen: boolean;
  onSelect: (tab: AppTab) => void;
  onCreate: () => void;
  onMore: () => void;
}

export const MobileTabBar: React.FC<MobileTabBarProps> = ({
  activeTab,
  moreOpen,
  onSelect,
  onCreate,
  onMore,
}) => {
  const moreActive = moreOpen || isMoreTab(activeTab);

  return (
    <nav className="mobile-tabbar min-[721px]:hidden" aria-label="App">
      {PRIMARY.slice(0, 2).map((item) => (
        <TabButton
          key={item.id}
          item={item}
          active={!moreOpen && activeTab === item.id}
          onClick={() => onSelect(item.id)}
        />
      ))}
      <button
        type="button"
        onClick={onCreate}
        aria-label="Create"
        className="mobile-create"
      >
        <Plus className="w-6 h-6" strokeWidth={2.25} />
      </button>
      <TabButton
        item={PRIMARY[2]}
        active={!moreOpen && activeTab === 'clients'}
        onClick={() => onSelect('clients')}
      />
      <button
        type="button"
        onClick={onMore}
        aria-label="More"
        aria-expanded={moreOpen}
        className={`mobile-tab ${moreActive ? 'is-active' : ''}`}
      >
        <MoreHorizontal className="w-[22px] h-[22px]" strokeWidth={moreActive ? 2.25 : 1.75} />
        <span>More</span>
      </button>
    </nav>
  );
};

const TabButton: React.FC<{
  item: { id: AppTab; label: string; icon: LucideIcon };
  active: boolean;
  onClick: () => void;
}> = ({ item, active, onClick }) => {
  const Icon = item.icon;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      className={`mobile-tab ${active ? 'is-active' : ''}`}
    >
      <Icon className="w-[22px] h-[22px]" strokeWidth={active ? 2.25 : 1.75} />
      <span>{item.label}</span>
    </button>
  );
};
