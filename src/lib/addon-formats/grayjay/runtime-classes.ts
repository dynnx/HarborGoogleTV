/** The classes and constants a Grayjay plugin expects to find. Written from the public plugin
 *  documentation and from what plugins pass to each constructor. Field names are the interface. */
export const CLASSES_SOURCE = String.raw`
function makeClasses() {
  var K = {};
  var fill = function (self, from) { if (from && typeof from === "object") for (var k of Object.keys(from)) self[k] = from[k]; };

  K.Type = {
    Source: { Dash: "DASH", HLS: "HLS", STATIC: "Static" },
    Feed: {
      Videos: "VIDEOS", Streams: "STREAMS", Mixed: "MIXED", Live: "LIVE", Subscriptions: "SUBSCRIPTIONS",
      Shorts: "SHORTS", Posts: "POSTS", Playlists: "PLAYLISTS", Movies: "MOVIES"
    },
    Order: { Chronological: "CHRONOLOGICAL", Views: "VIEWS", Rating: "RATING" },
    Date: { LastHour: "LAST_HOUR", Today: "TODAY", LastWeek: "LAST_WEEK", LastMonth: "LAST_MONTH", LastYear: "LAST_YEAR" },
    Duration: { Short: "SHORT", Medium: "MEDIUM", Long: "LONG" },
    Text: { RAW: 0, HTML: 1, MARKUP: 2, CODE: 3, Raw: 0, Html: 1, Markup: 2 },
    Chapter: { NORMAL: 0, SKIPPABLE: 5, SKIP: 6, SKIPONCE: 7 }
  };
  K.Language = {
    UNKNOWN: "Unknown", ENGLISH: "en", SPANISH: "es", FRENCH: "fr", GERMAN: "de", ITALIAN: "it", PORTUGUESE: "pt",
    PORTBRAZIL: "pt", RUSSIAN: "ru", TURKISH: "tr", THAI: "th", VIETNAMESE: "vi", KOREAN: "ko", JAPANESE: "ja",
    CHINESE: "zh", HINDI: "hi", INDONESIAN: "id", ARABIC: "ar", DUTCH: "nl", POLISH: "pl"
  };

  K.ScriptException = class ScriptException extends Error {
    constructor(type, message) {
      super(message === undefined ? String(type) : String(message));
      this.plugin_type = message === undefined ? "ScriptException" : String(type);
      this.msg = this.message;
    }
  };
  var problem = function (name, type) {
    K[name] = class extends K.ScriptException { constructor(message) { super(type, message == null ? "" : message); } };
    Object.defineProperty(K[name], "name", { value: name });
  };
  problem("CriticalException", "CriticalException");
  problem("UnavailableException", "UnavailableException");
  problem("AgeException", "AgeException");
  problem("TimeoutException", "ScriptTimeoutException");
  problem("LoginRequiredException", "ScriptLoginRequiredException");
  problem("ScriptLoginRequiredException", "ScriptLoginRequiredException");
  problem("ScriptImplementationException", "ScriptImplementationException");
  K.CaptchaRequiredException = class CaptchaRequiredException extends K.ScriptException {
    constructor(url, body) { super("CaptchaRequiredException", "captcha"); this.url = url; this.body = body; }
  };
  K.ReloadRequiredException = class ReloadRequiredException extends K.ScriptException {
    constructor(message, reloadData) { super("ReloadRequiredException", message || ""); this.reloadData = reloadData; }
  };

  K.PlatformID = class PlatformID {
    constructor(platform, id, pluginId, claimType, claimFieldType) {
      this.platform = platform; this.pluginId = pluginId; this.value = id;
      this.claimType = claimType || 0; this.claimFieldType = claimFieldType == null ? -1 : claimFieldType;
    }
  };
  K.PlatformContentID = class PlatformContentID {
    constructor(platform, id, pluginId) { this.platform = platform; this.pluginId = pluginId; this.value = id; }
  };
  K.PlatformAuthorLink = class PlatformAuthorLink {
    constructor(id, name, url, thumbnail, subscribers, membershipUrl) {
      this.id = id; this.name = name; this.url = url; this.thumbnail = thumbnail;
      if (subscribers !== undefined) this.subscribers = subscribers;
      if (membershipUrl !== undefined) this.membershipUrl = membershipUrl;
    }
  };
  K.PlatformAuthorMembershipLink = class PlatformAuthorMembershipLink extends K.PlatformAuthorLink {
    constructor(id, name, url, thumbnail, subscribers, membershipUrl) { super(id, name, url, thumbnail, subscribers, membershipUrl); }
  };
  K.Thumbnail = class Thumbnail { constructor(url, quality) { this.url = url; this.quality = quality || 0; } };
  K.Thumbnails = class Thumbnails { constructor(thumbnails) { this.sources = Array.isArray(thumbnails) ? thumbnails : thumbnails ? [thumbnails] : []; } };

  K.FilterGroup = class FilterGroup {
    constructor(name, filters, isMultiSelect, id) { this.name = name; this.filters = filters || []; this.isMultiSelect = !!isMultiSelect; this.id = id; }
  };
  K.FilterCapability = class FilterCapability {
    constructor(name, value, id) { this.name = name; this.value = value; this.id = id; }
  };
  K.ResultCapabilities = class ResultCapabilities {
    constructor(types, sorts, filters) { this.types = types || []; this.sorts = sorts || []; this.filters = filters || []; }
  };

  var record = function (name, kind, base, also) {
    K[name] = class extends (base || Object) {
      constructor(obj) {
        super(obj); obj = obj || {};
        fill(this, obj);
        if (kind != null) this.contentType = kind;
        this.plugin_type = name;
        if (also) also(this, obj);
      }
    };
    Object.defineProperty(K[name], "name", { value: name });
  };
  var dated = function (self, obj) {
    if (self.datetime == null && obj.uploadDate != null) self.datetime = obj.uploadDate;
  };
  record("PlatformContent", null, null, dated);
  record("PlatformContentDetails", null, null, dated);
  record("PlatformVideo", 1, K.PlatformContent, dated);
  record("PlatformVideoDetails", 1, K.PlatformVideo, function (self, obj) {
    self.video = obj.video || new K.VideoSourceDescriptor([]);
    self.subtitles = obj.subtitles || [];
  });
  record("PlatformShort", 1, K.PlatformVideo);
  record("PlatformPost", 2, K.PlatformContent, dated);
  record("PlatformPostDetails", 2, K.PlatformPost);
  record("PlatformWeb", 7, K.PlatformContent, dated);
  record("PlatformWebDetails", 7, K.PlatformWeb);
  record("PlatformArticle", 3, K.PlatformContent, dated);
  record("PlatformArticleDetails", 3, K.PlatformArticle);
  record("PlatformPlaylist", 4, K.PlatformContent, dated);
  record("PlatformPlaylistDetails", 4, K.PlatformPlaylist);
  record("PlatformNestedMediaContent", 11, K.PlatformContent, dated);
  record("PlatformLockedContent", 70, K.PlatformContent, dated);
  record("PlatformChannel", null);
  record("PlatformChannelContent", 60, K.PlatformContent);
  record("Comment", null);
  record("PlatformComment", null, K.Comment);

  K.RatingLikes = class RatingLikes { constructor(likes) { this.type = 1; this.likes = likes; } };
  K.RatingLikesDislikes = class RatingLikesDislikes { constructor(likes, dislikes) { this.type = 2; this.likes = likes; this.dislikes = dislikes; } };
  K.RatingScaler = class RatingScaler { constructor(value) { this.type = 3; this.value = value; } };

  K.VideoSourceDescriptor = class VideoSourceDescriptor {
    constructor(obj) {
      obj = obj || {};
      this.plugin_type = "MuxVideoSourceDescriptor"; this.isUnMuxed = false;
      if (Array.isArray(obj)) this.videoSources = obj; else { fill(this, obj); this.videoSources = obj.videoSources || []; }
    }
  };
  K.MuxVideoSourceDescriptor = K.VideoSourceDescriptor;
  K.UnMuxVideoSourceDescriptor = class UnMuxVideoSourceDescriptor {
    constructor(videoSources, audioSources) {
      this.plugin_type = "UnMuxVideoSourceDescriptor"; this.isUnMuxed = true;
      if (Array.isArray(videoSources) || audioSources) { this.videoSources = videoSources || []; this.audioSources = audioSources || []; }
      else { var obj = videoSources || {}; fill(this, obj); this.videoSources = obj.videoSources || []; this.audioSources = obj.audioSources || []; }
    }
  };
  K.UnMuxedVideoDescriptor = K.UnMuxVideoSourceDescriptor;
  K.UnMuxVideoDescriptor = K.UnMuxVideoSourceDescriptor;

  var stream = function (name, defaults, base) {
    K[name] = class extends (base || Object) {
      constructor(obj) {
        super(obj); obj = obj || {};
        for (var k of Object.keys(defaults)) if (this[k] === undefined) this[k] = defaults[k];
        fill(this, obj);
        this.plugin_type = name;
      }
    };
    Object.defineProperty(K[name], "name", { value: name });
  };
  stream("VideoUrlSource", { width: 0, height: 0, container: "", codec: "", name: "", bitrate: 0, duration: 0, url: "" });
  stream("VideoUrlWidevineSource", {}, K.VideoUrlSource);
  stream("VideoUrlRangeSource", {}, K.VideoUrlSource);
  stream("AudioUrlSource", { name: "", bitrate: 0, container: "", codec: "", duration: 0, url: "", language: "Unknown" });
  stream("AudioUrlWidevineSource", {}, K.AudioUrlSource);
  stream("AudioUrlRangeSource", {}, K.AudioUrlSource);
  stream("HLSSource", { name: "HLS", duration: 0, url: "", priority: false });
  stream("DashSource", { name: "Dash", duration: 0, url: "" });
  stream("DashWidevineSource", {}, K.DashSource);
  stream("DashManifestRawSource", { name: "", manifest: "", canMerge: false });
  stream("DashManifestRawAudioSource", { name: "", manifest: "" });
  stream("NamedSource", { name: "", url: "" });

  K.RequestModifier = class RequestModifier {
    constructor(obj) { fill(this, obj); if (this.allowByteSkip === undefined) this.allowByteSkip = true; }
    modifyRequest(url, headers) { return { url: url, headers: headers }; }
  };
  K.PlaybackTracker = class PlaybackTracker {
    constructor(interval) { this.nextRequest = interval || 10000; }
    setProgress(seconds) { throw new K.ScriptImplementationException("setProgress is missing"); }
  };

  var pager = function (name) {
    K[name] = class {
      constructor(results, hasMore, context) {
        this.plugin_type = name; this.results = results || []; this.hasMore = !!hasMore; this.context = context || {};
      }
      hasMorePagers() { return this.hasMore; }
      nextPage() { return new K[name]([], false, this.context); }
    };
    Object.defineProperty(K[name], "name", { value: name });
  };
  ["ContentPager", "VideoPager", "ChannelPager", "PlaylistPager", "CommentPager"].forEach(pager);
  K.LiveEventPager = class LiveEventPager {
    constructor(results, hasMore, context) {
      this.plugin_type = "LiveEventPager"; this.results = results || []; this.hasMore = !!hasMore;
      this.context = context || {}; this.nextRequest = 4000;
    }
    hasMorePagers() { return this.hasMore; }
    nextPage() { return new K.LiveEventPager([], false, this.context); }
  };

  K.LiveEvent = class LiveEvent { constructor(type) { this.type = type; } };
  K.LiveEventComment = class LiveEventComment extends K.LiveEvent {
    constructor(name, message, thumbnail, colorName, badges) {
      super(1); this.name = name; this.message = message; this.thumbnail = thumbnail; this.colorName = colorName; this.badges = badges;
    }
  };
  K.LiveEventEmojis = class LiveEventEmojis extends K.LiveEvent { constructor(emojis) { super(4); this.emojis = emojis; } };
  K.LiveEventDonation = class LiveEventDonation extends K.LiveEvent {
    constructor(amount, name, message, thumbnail, expire, colorDonation) {
      super(5); this.amount = amount; this.name = name; this.message = message || ""; this.thumbnail = thumbnail;
      this.expire = expire; this.colorDonation = colorDonation;
    }
  };
  K.LiveEventViewCount = class LiveEventViewCount extends K.LiveEvent { constructor(viewCount) { super(10); this.viewCount = viewCount; } };
  K.LiveEventRaid = class LiveEventRaid extends K.LiveEvent {
    constructor(targetUrl, targetName, targetThumbnail, isOutgoing) {
      super(100); this.targetUrl = targetUrl; this.targetName = targetName; this.targetThumbnail = targetThumbnail; this.isOutgoing = isOutgoing;
    }
  };
  return K;
}
`;
