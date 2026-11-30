import React from 'react';

const StatCard = React.memo(({ title, value, icon, trend, colorClass, bgColorClass }) => {
  return (
    <div className="bg-surface-container p-6 rounded-xl border border-outline-variant/10 shadow-lg group hover:bg-surface-container-high transition-all duration-300">
      <div className="flex justify-between items-start mb-4">
        <div className={`p-2 ${bgColorClass} rounded-lg`}>
          <span className={`material-symbols-outlined ${colorClass}`}>{icon}</span>
        </div>
        <span className="text-[10px] uppercase font-label tracking-widest text-on-surface-variant">{title}</span>
      </div>
      <h3 className={`text-3xl font-headline font-bold mb-1 ${colorClass}`}>{value}</h3>
      <p className={`text-xs flex items-center gap-1 ${colorClass}/80`}>
        <span className="material-symbols-outlined text-sm">{trend.icon}</span>
        {trend.text}
      </p>
    </div>
  );
});

export default StatCard;
