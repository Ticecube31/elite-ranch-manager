import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Plus, X } from 'lucide-react';

const PURPLE = 'hsl(var(--primary))';

/**
 * Calves of one animal, with a menu to link another animal as her calf.
 * The spreadsheet passes `animal`, her `calves` and `getAnimals`, so a row costs nothing until its
 * menu is opened; `animals` alone (the older form) still works.
 */
export default function ChildrenCell({ animalId, animal, calves: givenCalves, animals, getAnimals, onAddChild, onRemoveChild }) {
  const [showMenu, setShowMenu] = useState(false);
  const [menuPos, setMenuPos] = useState({ top: 0, left: 0 });
  const [search, setSearch] = useState('');
  const buttonRef = useRef(null);
  const menuRef = useRef(null);

  const allAnimals = () => (getAnimals ? getAnimals() : animals) || [];
  const currentAnimal = animal || allAnimals().find(a => a.id === animalId);
  const isFemale = currentAnimal?.sex === 'Female';

  // Calves with this animal as mother (strict mother_id relationship)
  const calves = !isFemale ? [] : givenCalves || allAnimals().filter(a => a.mother_id === animalId);

  // The animals that could be linked: worked out only while the menu is open
  const filteredChildren = useMemo(() => {
    if (!showMenu) return [];
    const linked = new Set(calves.map((c) => c.id));
    const q = search.toLowerCase();
    return allAnimals().filter(a =>
      a.id !== animalId && !linked.has(a.id) &&
      (String(a.tag_number ?? '').includes(search) || String(a.animal_type ?? '').toLowerCase().includes(q))
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showMenu, search, calves, animalId]);

  const handleAddChild = (childId) => {
    onAddChild?.(childId);
    setShowMenu(false);
  };

  useEffect(() => {
    if (showMenu && buttonRef.current) {
      const rect = buttonRef.current.getBoundingClientRect();
      setMenuPos({
        top: rect.bottom + window.scrollY,
        left: rect.left + window.scrollX
      });
    }
  }, [showMenu]);

  useEffect(() => {
    function handleClickOutside(event) {
      if (menuRef.current && !menuRef.current.contains(event.target) && buttonRef.current && !buttonRef.current.contains(event.target)) {
        setShowMenu(false);
      }
    }
    if (showMenu) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [showMenu]);

  // Non-female animals show only a dash
  if (!isFemale) {
    return <span className="text-xs text-muted-foreground/60">—</span>;
  }

  return (
    <div className="relative">
      <div className="flex flex-wrap gap-1 items-start">
        {calves.length > 0 ? (
          <>
            {calves.map(calf => (
              <div
                key={calf.id}
                className="inline-flex items-center gap-1 px-2 py-1 text-xs font-semibold rounded-full whitespace-nowrap"
                style={{ background: 'hsl(var(--primary-soft))', color: 'hsl(var(--primary))' }}
              >
                #{calf.tag_number}
                <button
                  onClick={() => onRemoveChild?.(calf.id)}
                  className="ml-1 hover:opacity-70 transition-opacity"
                  title="Remove child"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}
          </>
        ) : (
          <span className="text-xs text-muted-foreground/60">—</span>
        )}
        
        {/* Add child button - only for females */}
        <button
          ref={buttonRef}
          onClick={() => setShowMenu(!showMenu)}
          className="inline-flex items-center justify-center w-5 h-5 rounded-full hover:bg-primary/5 transition-colors"
          style={{ color: PURPLE }}
          title="Add child"
        >
          <Plus className="w-3 h-3" />
        </button>
      </div>

      {/* Dropdown menu */}
      {showMenu && (
        <div ref={menuRef} className="fixed bg-card border border-border rounded-lg shadow-lg z-[9999] min-w-[240px]" style={{ top: `${menuPos.top}px`, left: `${menuPos.left}px` }}>
          <input
            autoFocus
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search..."
            className="w-full px-3 py-2 text-xs border-b border-border outline-none focus:bg-primary/5"
          />
          <div className="max-h-48 overflow-y-auto p-2">
            {filteredChildren.length > 0 ? (
              filteredChildren.map(child => (
                <button
                  key={child.id}
                  onClick={() => {
                    handleAddChild(child.id);
                    setSearch('');
                  }}
                  className="w-full text-left px-2 py-1 text-xs hover:bg-primary/5 rounded text-foreground whitespace-nowrap"
                >
                  <strong>#{child.tag_number}</strong> ({child.animal_type}) ({child.birth_year || '—'})
                </button>
              ))
            ) : (
              <p className="text-xs text-muted-foreground px-2 py-1">No animals found</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}