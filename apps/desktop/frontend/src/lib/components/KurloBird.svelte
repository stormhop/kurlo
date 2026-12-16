<script lang="ts">
  import { BIRD_BODY, BIRD_EYE, BIRD_LEGS, BIRD_STRIPE, BIRD_WING } from '../bird';

  let {
    mode = 'perched',
    envelope = false,
    branch = false,
    size = '3rem',
    tone = 'brand',
  }: {
    mode?: 'perched' | 'flying' | 'still';
    envelope?: boolean;
    branch?: boolean;
    size?: string;
    tone?: 'brand' | 'current';
  } = $props();

  const width = $derived(branch ? 860 : 580);
  const height = $derived(envelope ? 560 : branch ? 500 : 460);
</script>

<svg
  class="kurlo-bird kurlo-bird-bob kurlo-bird-{mode} kurlo-bird-tone-{tone}"
  viewBox="{branch ? 80 : 220} 290 {width} {height}"
  style={`width: ${size}; aspect-ratio: ${width} / ${height}`}
  aria-hidden="true"
  focusable="false"
>
  <g>
    {#if envelope}
      <g transform="translate(495 752) rotate(-5)">
        <rect class="kurlo-bird-envelope" x="-62" y="0" width="124" height="82" rx="6" />
        <path class="kurlo-bird-envelope-flap" d="M -62 2 L 0 44 L 62 2" />
      </g>
    {/if}
    {#each BIRD_LEGS as leg (leg.x)}
      <rect class="kurlo-bird-body" x={leg.x} y={leg.y} width={leg.width} height={leg.height} rx="12" />
    {/each}
    {#if branch}
      <path class="kurlo-bird-branch" d="M 115 758 Q 242 719 390 729 T 803 683 M 257 732 Q 208 718 174 675" />
      <path class="kurlo-bird-leaves" d="M 786 687 Q 786 589 893 572 Q 884 663 786 687 M 789 687 Q 850 645 924 695 Q 856 747 789 687" />
    {/if}
    <path class="kurlo-bird-body" d={BIRD_BODY} />
    <path class="kurlo-bird-stripe" d={BIRD_STRIPE} />
    <circle class="kurlo-bird-eye" cx={BIRD_EYE.cx} cy={BIRD_EYE.cy} r={BIRD_EYE.r} />
    <path class="kurlo-bird-wing" d={BIRD_WING} />
  </g>
</svg>

<style>
  .kurlo-bird {
    display: block;
    flex-shrink: 0;
    overflow: visible;
  }
  .kurlo-bird-body {
    fill: var(--accent-text);
  }
  .kurlo-bird-stripe {
    fill: none;
    stroke: var(--accent-highlight);
    stroke-width: 34;
    stroke-linecap: round;
  }
  .kurlo-bird-wing {
    fill: var(--accent-highlight);
    transform-box: fill-box;
    transform-origin: 88% 18%;
  }
  .kurlo-bird-eye {
    fill: #ffffff;
    transform-box: fill-box;
    transform-origin: center;
    animation: kurlo-bird-blink 4.5s infinite;
  }
  .kurlo-bird-tone-current .kurlo-bird-body {
    fill: currentColor;
  }
  .kurlo-bird-tone-current .kurlo-bird-stripe {
    stroke: color-mix(in srgb, currentColor 45%, transparent);
  }
  .kurlo-bird-tone-current .kurlo-bird-wing {
    fill: color-mix(in srgb, currentColor 45%, transparent);
  }
  .kurlo-bird-envelope {
    fill: #f7f3ea;
    stroke: #d9cfb8;
    stroke-width: 4;
  }
  .kurlo-bird-envelope-flap {
    fill: none;
    stroke: #b9ad93;
    stroke-width: 6;
    stroke-linejoin: round;
  }
  .kurlo-bird-still .kurlo-bird-eye {
    animation: none;
  }
  .kurlo-bird-branch {
    fill: none;
    stroke: var(--text-3);
    stroke-width: 32;
    stroke-linecap: round;
  }
  .kurlo-bird-leaves {
    fill: var(--success);
  }
  .kurlo-bird-perched.kurlo-bird-bob {
    animation: kurlo-bird-bob 2.6s ease-in-out 3;
  }
  .kurlo-bird-perched .kurlo-bird-eye {
    animation-iteration-count: 2;
  }
  .kurlo-bird-flying.kurlo-bird-bob {
    animation: kurlo-bird-bob 0.9s ease-in-out infinite;
  }
  .kurlo-bird-flying .kurlo-bird-wing {
    animation: kurlo-bird-flap 0.18s ease-in-out infinite alternate;
  }

  @keyframes kurlo-bird-bob {
    50% { transform: translateY(-3%); }
  }
  @keyframes kurlo-bird-flap {
    from { transform: rotate(-10deg); }
    to { transform: rotate(42deg) scaleY(0.75); }
  }
  @keyframes kurlo-bird-blink {
    0%, 93%, 100% { transform: scaleY(1); }
    96% { transform: scaleY(0.1); }
  }

  @media (prefers-reduced-motion: reduce) {
    .kurlo-bird-bob,
    .kurlo-bird-wing,
    .kurlo-bird-eye {
      animation: none !important;
    }
  }
</style>
