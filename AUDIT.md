# Equicord -> Sunbird Compatibility Audit

Automated scan of `Equicord/Equicord` (`src/plugins` + `src/equicordplugins`) against Sunbird's QuickJS `phoenix` API.

## Summary

- **Total Equicord plugins scanned:** 376
- **Ported in this repository (`src/plugins/`):** 31
- **Direct name overlap already shipped by `sunbird-tools/sunbird`:** 38
- **Patchless / CSS-free / Native-free in Equicord:** 73
- **Declare Webpack `patches`:** 257
- **Include `.css` stylesheets:** 152
- **Include Electron `native.ts` modules:** 24

## Ported Plugins in This Repository (31)

- `atSomeone`
- `baseDecoder`
- `bypassStatus`
- `clearURLs`
- `copyProfileColors`
- `copyUserMention`
- `copyUserURLs`
- `equicordQuestify` (Phoenix-native adaptation of `equicordplugins/questify`, named separately so it never collides with Sunbird's `questify.wasm`)
- `friendInvites`
- `googleThat`
- `greentext`
- `ingtoninator`
- `messageNotifier`
- `moreCommands`
- `normalizeMessageLinks`
- `pingNotifications`
- `polishWording`
- `repeatMessages`
- `replyPingControl`
- `scheduledMessages`
- `sedEnhanced`
- `signature`
- `splitLargeMessages`
- `stickerBlocker`
- `talkInReverse`
- `textReplace`
- `toneIndicators`
- `unindent`
- `unitConverter`
- `voiceChatUtils`
- `writeUpperCase`

## Equicord Plugins Already Covered by Upstream Sunbird

- `equicordplugins/blockKeywords`
- `equicordplugins/favoriteAnything`
- `equicordplugins/globalBadges`
- `equicordplugins/questify`
- `plugins/alwaysExpandRoles`
- `plugins/anonymiseFileNames`
- `plugins/biggerStreamPreview`
- `plugins/blurNsfw`
- `plugins/callTimer`
- `plugins/clearURLs`
- `plugins/dearrow`
- `plugins/disableCallIdle`
- `plugins/gameActivityToggle`
- `plugins/gifPaste`
- `plugins/memberCount`
- `plugins/messageLatency`
- `plugins/moreQuickReactions`
- `plugins/newGuildSettings`
- `plugins/noBlockedMessages`
- `plugins/noF1`
- `plugins/noPendingCount`
- `plugins/noProfileThemes`
- `plugins/noReplyMention`
- `plugins/notificationVolume`
- `plugins/reverseImageSearch`
- `plugins/sendTimestamps`
- `plugins/serverListIndicators`
- `plugins/showMeYourName`
- `plugins/showTimeoutDuration`
- `plugins/silentMessageToggle`
- `plugins/silentTyping`
- `plugins/textReplace`
- `plugins/translate`
- `plugins/typingIndicator`
- `plugins/unsuppressEmbeds`
- `plugins/validUser`
- `plugins/viewIcons`
- `plugins/viewRaw`

## Remaining Patchless Candidates (Not Yet Ported)

These Equicord plugins do not use Webpack `patches`, `.css` files, or Electron `native.ts` modules, though most rely on browser/desktop APIs (Canvas, Web Audio, WebSockets, DOM selection, or `NavigationRouter`):

- `equicordplugins/animalese` (Flux)
- `equicordplugins/autoJumpToMessage` (DOM, Flux)
- `equicordplugins/autoZipper` (DOM)
- `equicordplugins/downloadAllAttachments` (TSX/UI)
- `equicordplugins/equissant` (DOM)
- `equicordplugins/followVoiceUser` (TSX/UI, Flux, ContextMenu)
- `equicordplugins/guildPickerDumper` (TSX/UI, DOM, ContextMenu)
- `equicordplugins/hideChatButtons` (TSX/UI)
- `equicordplugins/hopOn` (TSX/UI, Flux)
- `equicordplugins/husk` (TSX/UI, RestAPI)
- `equicordplugins/idleAutoRestart` (TSX/UI, DOM)
- `equicordplugins/jumpTo` (TSX/UI, RestAPI, ContextMenu)
- `equicordplugins/keyboardSounds` (DOM)
- `equicordplugins/lastActive` (TSX/UI, RestAPI, ContextMenu)
- `equicordplugins/messageBurst` (DOM)
- `equicordplugins/messageFetchTimer` (TSX/UI)
- `equicordplugins/micLoopbackTester` (TSX/UI)
- `equicordplugins/moyai` (DOM, Flux)
- `equicordplugins/noNitroUpsell` (Flux)
- `equicordplugins/orbolayBridge` (TSX/UI, Flux)
- `equicordplugins/partyMode` (JS/Browser)
- `equicordplugins/quickThemeSwitcher.discordDesktop` (TSX/UI, DOM)
- `equicordplugins/quoter` (TSX/UI, DOM, ContextMenu)
- `equicordplugins/saveFavoriteGIFs` (TSX/UI, Commands)
- `equicordplugins/screenRecorder.equibop` (TSX/UI, ContextMenu)
- `equicordplugins/sekaiStickers` (TSX/UI, DOM)
- `equicordplugins/serverSearch` (TSX/UI)
- `equicordplugins/silenceUsers` (JS/Browser)
- `equicordplugins/snowfall` (TSX/UI, DOM)
- `equicordplugins/statusWhileActive.desktop` (Flux)
- `equicordplugins/steamStatusSync` (TSX/UI, Flux)
- `equicordplugins/toggleVideoBind` (DOM)
- `equicordplugins/triviaAI` (TSX/UI, ContextMenu)
- `equicordplugins/voiceJoinMessages` (Flux)
- `equicordplugins/voiceRejoin` (TSX/UI, Flux)
- `equicordplugins/webpackTarball` (TSX/UI, DOM)
- `plugins/addAttachments` (TSX/UI, DOM, RestAPI)
- `plugins/arRPC.web` (TSX/UI)
- `plugins/autoDndWhilePlaying.discordDesktop` (Flux)
- `plugins/copyEmojiMarkdown` (TSX/UI, ContextMenu)
- `plugins/devCompanion.dev` (TSX/UI, DOM)
- `plugins/dontRoundMyTimestamps` (JS/Browser)
- `plugins/f8break` (DOM)
- `plugins/noMiddleClickPaste` (DOM)
- `plugins/petpet` (DOM, Commands)
- `plugins/previewMessage` (TSX/UI, Flux)
- `plugins/quickMention` (TSX/UI)
- `plugins/quickReply` (DOM, Flux)
- `plugins/replaceGoogleSearch` (TSX/UI, DOM, ContextMenu)
- `plugins/spotifyShareCommands` (Commands)
- `plugins/startupTimings` (TSX/UI)
- `plugins/streamerModeOnStream` (Flux)
- `plugins/vcNarrator` (TSX/UI, DOM, Flux)
