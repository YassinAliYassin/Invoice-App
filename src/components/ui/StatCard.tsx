import React from 'react';
import { LucideIcon, TrendingUp, TrendingDown } from 'lucide-react';

interface StatCardProps {
  label: string;
  value: string;
  hint?: React.ReactNode;
  icon?: LucideIcon;
  tone?: 'default' | 'success' | 'danger' | 'warning' | 'brand';
  trend?: number;
  onClick?: () => void;
}

export const StatCard: React.FC<StatCardProps> = ({
  label,
  value,
  hint,
  icon: Icon,
  trend,
  onClick,
}) => {
  const className = `bg-white border border-[#e7edf1] rounded-[14px] shadow-[0_3px_12px_rgba(20,40,60,0.025)] p-[18px] text-left w-full max-[720px]:p-3.5 ${
    onClick ? 'cursor-pointer hover:-translate-y-0.5 transition-transform' : ''
  }`;
  const body = (
    <>
      <div className="flex justify-between items-center text-[#718096] text-[11px] max-[720px]:text-[10px]">
        <span>{label}</span>
        {Icon && (
          <span className="w-[30px] h-[30px] rounded-[9px] bg-[#e9f8f2] text-[#0e805d] grid place-items-center">
            <Icon className="w-3.5 h-3.5" />
          </span>
        )}
      </div>
      <p className="text-[23px] max-[1050px]:text-[19px] max-[390px]:text-[17px] font-extrabold tracking-[-0.7px] text-[#10243a] mt-3.5 mb-1.5 tabular-nums">
        {value}
      </p>
      {(hint || trend !== undefined) && (
        <div className="text-[10px] max-[720px]:text-[9px] text-[#718096] leading-relaxed">
          {trend !== undefined && (
            <span
              className={`inline-flex items-center gap-0.5 font-bold mr-1 ${
                trend >= 0 ? 'text-[#0e805d]' : 'text-[#d95b5b]'
              }`}
            >
              {trend >= 0 ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
              {Math.abs(trend).toFixed(1)}%
            </span>
          )}
          {hint}
        </div>
      )}
    </>
  );
  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={className}>
        {body}
      </button>
    );
  }
  return <article className={className}>{body}</article>;
};
