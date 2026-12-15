import { Component, input } from '@angular/core';

/**
 * The slotlock mark: a padlock whose body is a single booking slot. The
 * wordmark sets "lock" in the signal green the app uses for a confirmed hold.
 */
@Component({
  selector: 'app-brand',
  template: `
    <span class="brand" [class.brand-on-dark]="onDark()">
      <svg class="brand-mark" viewBox="0 0 32 32" aria-hidden="true">
        <rect width="32" height="32" rx="8" class="mark-tile" />
        <path d="M11 14v-3a5 5 0 0 1 10 0v3" class="mark-shackle" />
        <rect x="7.5" y="14" width="17" height="11" rx="2.5" class="mark-body" />
        <rect x="11" y="18.5" width="10" height="2" rx="1" class="mark-slot" />
      </svg>
      <span class="brand-word">slot<span class="brand-lock">lock</span></span>
    </span>
  `,
})
export class Brand {
  readonly onDark = input(false);
}
