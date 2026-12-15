<script module lang="ts">
  const ICONS = {
    back: "M15 5l-7 7 7 7",
    check: "M5 12.5l4.5 4.5L19 7.5",
    close: "M6 6l12 12M18 6L6 18",
    copy: "M9 9h11v11H9zM5 15H4V4h11v1",
    dash: "M3 12h4M10 12h4M17 12h4",
    download: "M12 4v11M7 10l5 5 5-5M5 20h14",
    edit: "M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4",
    eye: "M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
    eyeOff: "M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM4 4l16 16",
    filter: "M4 5h16l-6 7.5V19l-4 2v-8.5z",
    heatmap: "M3 4h11v9H3zM3 13h11v7H3zM14 4h7v6h-7zM14 10h7v10h-7z",
    lock: "M7 11V7a5 5 0 0 1 10 0v4M5 11h14v10H5zM12 15v2",
    next: "M9 5l7 7-7 7",
    pause: "M8 5v14M16 5v14",
    play: "M7 5l12 7-12 7z",
    plus: "M12 5v14M5 12h14",
    refresh: "M20 12a8 8 0 1 1-2.3-5.6M20 4v5h-5",
    save: "M5 4a1 1 0 0 1 1-1h10l4 4v12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1zM8 3v5h7V3M8 20v-6h8v6",
    settings:
      "M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z",
    side: "M4 5h16v14H4zM12 5v14",
    single: "M4 5h16v14H4z",
    stacked: "M4 5h16v14H4zM4 12h16",
    share: "M12 15V4M8 8l4-4 4 4M7 12H5v8h14v-8h-2",
    table: "M3 5h18v14H3zM3 10h18M3 14.5h18M12 5v14",
    transfer: "M8 20V5M4 9l4-4 4 4M16 4v15M12 15l4 4 4-4",
    trash: "M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3",
    upload: "M12 15V4M7 9l5-5 5 5M5 20h14",
  };
  export type IconName = keyof typeof ICONS;
</script>

<script lang="ts">
  let { name }: { name: IconName } = $props();
</script>

<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[name]} /></svg>
