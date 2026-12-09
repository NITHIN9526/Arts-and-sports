import React, { useId } from 'react';
import { Search } from 'lucide-react';
export function SearchInput({ value, onChange, placeholder = 'Search...', label = 'Search', id }: { value: string; onChange: (v: string) => void; placeholder?: string; label?: string; id?: string }) {
  const generatedId = useId();
  const inputId = id || generatedId;
  return (
    <div>
      <label htmlFor={inputId} className="sr-only">{label}</label>
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" size={16} />
        <input
          id={inputId}
          value={value}
          onChange={e => onChange(e.target.value)}
          placeholder={placeholder}
          aria-label={label}
          className="pl-9 pr-4 py-2 border border-gray-200 rounded-lg text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white w-full min-h-[42px]"
        />
      </div>
    </div>
  );
}
