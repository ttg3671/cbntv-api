export const ContentType = Object.freeze({
    MOVIE: 'movie',
    WEB_SERIES: 'web_series',
    EPISODES: 'episodes'
});

export const DeviceType = Object.freeze({
    ANDROID: 'android',
    IOS: 'ios',
    WEB: 'web',
    TV: 'tv'
});

export const SubscriptionStatus = Object.freeze({
    ACTIVE: 'active',
    PAST_DUE: 'past_due',
    CANCELED: 'canceled',
    INCOMPLETE: 'incomplete',
    TRIALING: 'trialing'
});

export const Status = Object.freeze({
    ACTIVE: 'Active',
    INACTIVE: 'Inactive'
});

export const DayOfWeek = Object.freeze({
    MON: 'Mon',
    TUE: 'Tue',
    WED: 'Wed',
    THU: 'Thu',
    FRI: 'Fri',
    SAT: 'Sat',
    SUN: 'Sun'
});

export const UIStyle = Object.freeze({
  GRID: 'grid',
  LIST: 'list',
  SCROLL: 'scroll'
});

export const LayoutType = Object.freeze({
  HORIZONTAL_SCROLL: 'horizontal_scroll',
  VERTICAL_GRID: 'vertical_grid',
  FEATURED_HERO: 'featured_hero'
});

export const AspectRatio = Object.freeze({
  WIDE: '16:9',
  SQUARE: '1:1',
  TALL: '9:16'
});

export const VideoUIStyle = Object.freeze({
  HORIZONTAL: 'horizontal',
  VERTICAL: 'vertical'
});