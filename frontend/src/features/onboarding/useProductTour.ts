import { useCallback, useEffect, useRef } from 'react';
import { driver, type DriveStep } from 'driver.js';
import 'driver.js/dist/driver.css';
import { STORAGE_KEYS } from '@/shared/constants/Storage';

interface UseProductTourOptions {
  autoStart?: boolean;
  ready?: boolean;
}

export function useProductTour({ autoStart = false, ready = true }: UseProductTourOptions = {}) {
  const hasAutoStartedRef = useRef(false);

  const startTour = useCallback(() => {
    const allSteps: DriveStep[] = [
      {
        element: '[data-tour="editor-panel"]',
        popover: {
          title: 'Forgiving DBML Editor & History',
          description:
            'Write DBML here with live canvas sync. Supports optional relationships (?>, <?), Enums, Records, TableGroups, indexes, and checks without breaking on partial edits.',
          side: 'right',
          align: 'start',
        },
      },
      {
        element: '[data-tour="canvas-area"]',
        popover: {
          title: 'Interactive ER Canvas',
          description:
            'Drag tables and sticky notes, hover tables to highlight connected relationships, and double-click any table to jump straight to its DBML code.',
          side: 'left',
          align: 'center',
        },
      },
      {
        element: '[data-tour="canvas-toolbar"]',
        popover: {
          title: 'Layout, Entities & Diff Controls',
          description:
            'Add tables or sticky notes, run Dagre/ELK auto-layout in one click, filter changes against published versions, and zoom or fit the canvas.',
          side: 'bottom',
          align: 'center',
        },
      },
      {
        element: '[data-tour="workspace-menu"]',
        popover: {
          title: 'Import, Export, PNG & Sharing',
          description:
            'Import existing Postgres/Prisma/Mongo schemas, export production code or high-res PNGs, and share with teammates by email or company domain.',
          side: 'bottom',
          align: 'end',
        },
      },
      {
        element: '[data-tour="features-btn"]',
        popover: {
          title: 'Explore All Features Anytime',
          description:
            'Open the full feature overview or replay this walkthrough whenever you want.',
          side: 'bottom',
          align: 'end',
        },
      },
    ];

    const availableSteps = allSteps.filter((step) => {
      if (!step.element || typeof step.element !== 'string') return true;
      return document.querySelector(step.element) !== null;
    });

    if (availableSteps.length === 0) return;

    const driverObj = driver({
      showProgress: true,
      animate: true,
      allowClose: true,
      overlayOpacity: 0.45,
      popoverClass: 'schemaflow-tour-popover',
      steps: availableSteps,
      onDestroyStarted: () => {
        try {
          localStorage.setItem(STORAGE_KEYS.TOUR_COMPLETED, 'true');
        } catch {
          // Ignore storage errors
        }
        driverObj.destroy();
      },
    });

    driverObj.drive();
  }, []);

  useEffect(() => {
    if (!autoStart || !ready || hasAutoStartedRef.current) return;

    let completed = false;
    try {
      completed = localStorage.getItem(STORAGE_KEYS.TOUR_COMPLETED) === 'true';
    } catch {
      completed = false;
    }

    if (completed) return;
    hasAutoStartedRef.current = true;

    const timer = window.setTimeout(() => {
      startTour();
    }, 650);

    return () => window.clearTimeout(timer);
  }, [autoStart, ready, startTour]);

  return { startTour };
}
