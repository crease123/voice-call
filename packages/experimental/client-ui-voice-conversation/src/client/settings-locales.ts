/** Locale-owned voice settings, preview controls, and recovery advice. */
import type {} from '@deepseek-ai/dsh-client-ui-slots'

/** Settings dictionary namespace. */
export const SETTINGS_NS = 'voice-conversation.settings'
/** English settings copy and key source. */
export const settingsEn = {
  doubaoCredentials: 'Doubao credentials', apiKey: 'API key', appId: 'App ID (legacy console)', accessToken: 'Access token (legacy console)',
  configured: 'Configured', notConfigured: 'Not configured', keepCredential: 'Leave empty to keep the saved value', enterCredential: 'Enter your credential',
  credentialHint: 'Use an API key, or both App ID and Access token for the legacy console. API key takes priority. Apply saves to the Host credential store; saved secrets are never displayed. Enable the realtime dialogue service in Volcengine. Restore defaults does not remove credentials.',
  credentialsUnavailable: 'Credential controls are unavailable. Reopen settings after updating the Host.',
  title: 'Voice call', description: 'Choose the call mode, the Doubao voice, and how the assistant sounds.',
  callMode: 'Call mode', callModeVoice: 'Voice call (Doubao Seeduplex)', callModeVideo: 'Video call (Doubao SeedRealtime)',
  callModeHint: 'Realtime voice uses Doubao Seeduplex for a full-duplex call. Complex work is delegated to this conversation’s Agent through delegate_to_agent; approvals still appear in the app, and the spoken exchange is saved as a call receipt when you hang up.',
  callModeVideoHint: 'Video calls send up to two JPEG frames per second from your camera; the model sees and discusses the scene, but replies with voice only. Complex work is delegated to this conversation’s Agent.',
  speaker: 'Voice', xiaohe: 'Xiaohe 2.0', xiaoheDescription: 'Clear, warm female voice', vivi: 'Vivi 2.0', viviDescription: 'Bright, expressive female voice',
  yunzhou: 'Yunzhou 2.0', yunzhouDescription: 'Steady, relaxed male voice', xiaotian: 'Xiaotian 2.0', xiaotianDescription: 'Clear, youthful male voice',
  customDescription: 'Custom voice configured on the Host',
  speechRate: 'Speech rate', volume: 'Playback volume', volumeHint: 'Saved in this client only. This does not change system volume.',
  example: 'Preview text', exampleDefault: 'Hello! I am ready to help. Let us explore your next idea together.',
  preview: 'Preview voice', stop: 'Stop preview', previewing: 'Playing preview…',
  previewHint: 'Preview uses these draft settings. During a call, microphone input and playback pause until preview ends.',
  defaults: 'Restore defaults', cancel: 'Cancel', apply: 'Apply', applying: 'Applying…', close: 'Close voice settings',
  loading: 'Loading voice settings…', loadError: 'Voice settings could not be loaded. Close and reopen to retry.',
  previewError: 'The preview failed. Check the speech service and audio output, then retry.',
  saveError: 'Some changes could not be saved. Credentials already accepted by the Host remain saved. Reopen settings to check and retry.',
  readonly: 'Voice preferences are read-only in this profile.', changed: 'Changes apply to the next call or preview.',
}
/** Chinese settings copy checked against the English keys. */
export const settingsZh = {
  doubaoCredentials: '豆包凭据', apiKey: 'API Key', appId: 'App ID（旧控制台）', accessToken: 'Access Token（旧控制台）',
  configured: '已配置', notConfigured: '未配置', keepCredential: '留空保留已保存的凭据', enterCredential: '填写你自己的凭据',
  credentialHint: '填写 API Key，或旧控制台的 App ID 与 Access Token。API Key 优先。点击应用后保存到宿主凭据库，已保存的密钥不会回显。请在火山引擎开通实时对话服务。恢复默认不会删除凭据。',
  credentialsUnavailable: '凭据设置暂不可用，请更新宿主后重新打开设置。',
  title: '语音通话', description: '选择通话方式、豆包音色，以及助手说话的方式。',
  callMode: '通话方式', callModeVoice: '语音通话（豆包 Seeduplex）', callModeVideo: '视频通话（豆包 SeedRealtime）',
  callModeHint: '实时语音用豆包 Seeduplex 做全双工通话。需要操作电脑时，通过 delegate_to_agent 交给当前会话的 Agent，审批仍会出现在应用里；挂断后会把通话内容整理成一份通话记录写入会话。',
  callModeVideoHint: '视频通话以每秒最多 2 帧上传摄像头画面，模型能看见并讨论镜头内容，但只回复语音；需要操作电脑时仍交给当前会话的 Agent。',
  speaker: '音色', xiaohe: '小何 2.0', xiaoheDescription: '清晰温暖的女声', vivi: 'Vivi 2.0', viviDescription: '明亮富有表现力的女声',
  yunzhou: '云舟 2.0', yunzhouDescription: '沉稳放松的男声', xiaotian: '小天 2.0', xiaotianDescription: '清晰年轻的男声',
  customDescription: '宿主上配置的自定义音色',
  speechRate: '语速', volume: '播放音量', volumeHint: '仅保存在当前客户端，不改变系统音量',
  example: '试听文本', exampleDefault: '你好！我准备好了，让我们一起探索你的下一个想法。',
  preview: '试听声音', stop: '停止试听', previewing: '正在试听…',
  previewHint: '试听使用当前草稿；通话中试听时暂停收音和播放，结束后恢复',
  defaults: '恢复默认', cancel: '取消', apply: '应用', applying: '正在应用…', close: '关闭语音设置',
  loading: '正在加载语音设置…', loadError: '无法加载语音设置，请关闭后重新打开重试',
  previewError: '试听失败，请检查语音服务和音频输出后重试',
  saveError: '部分设置未保存；已被宿主接受的凭据会保留，请重新打开检查后重试',
  readonly: '当前配置中的语音参数为只读', changed: '更改从下一次通话或试听开始生效',
} satisfies Record<keyof typeof settingsEn, string>

/** Japanese voice settings and preview controls. */
export const settingsJa = {
  doubaoCredentials: 'Doubao の認証情報', apiKey: 'API キー', appId: 'App ID（旧コンソール）', accessToken: 'アクセストークン（旧コンソール）',
  configured: '設定済み', notConfigured: '未設定', keepCredential: '空欄のまま保存済みの値を使用', enterCredential: '認証情報を入力',
  credentialHint: 'API キー、または旧コンソールの App ID とアクセストークンを入力します。API キーが優先されます。適用するとホストの認証情報ストアに保存され、保存済みの値は表示されません。Volcengine でリアルタイム対話サービスを有効にしてください。既定値に戻しても認証情報は削除されません。',
  credentialsUnavailable: '認証情報の設定を利用できません。ホストを更新してから設定を開き直してください。',
  title: '音声通話', description: '通話モード、Doubao の声、アシスタントの話し方を選びます。',
  callMode: '通話モード', callModeVoice: '音声通話（Doubao Seeduplex）', callModeVideo: 'ビデオ通話（Doubao SeedRealtime）',
  callModeHint: 'リアルタイム音声は Doubao Seeduplex による全二重通話です。PC 操作が必要な場合は delegate_to_agent でこの会話の Agent に委任し、承認はアプリに表示されます。通話を終了すると会話に通話記録が残ります。',
  callModeVideoHint: 'ビデオ通話はカメラ映像を毎秒最大 2 フレーム送信します。モデルは映像を見て会話しますが、返答は音声のみです。PC 操作はこの会話の Agent に委任します。',
  speaker: '声', xiaohe: 'Xiaohe 2.0', xiaoheDescription: '明瞭で温かい女性の声', vivi: 'Vivi 2.0', viviDescription: '明るく表情豊かな女性の声',
  yunzhou: 'Yunzhou 2.0', yunzhouDescription: '落ち着いた穏やかな男性の声', xiaotian: 'Xiaotian 2.0', xiaotianDescription: '明瞭で若々しい男性の声',
  customDescription: 'ホストに設定されたカスタム音声',
  speechRate: '話す速さ', volume: '再生音量', volumeHint: 'このクライアントにのみ保存されます。システムの音量は変わりません。',
  example: '試聴テキスト', exampleDefault: 'こんにちは！お手伝いする準備ができました。次のアイデアを一緒に考えましょう。',
  preview: '声を試聴', stop: '試聴を停止', previewing: '試聴中…',
  previewHint: '試聴には編集中の設定を使います。通話中は試聴が終わるまでマイク入力と再生を一時停止します。',
  defaults: '既定値に戻す', cancel: 'キャンセル', apply: '適用', applying: '適用中…', close: '音声設定を閉じる',
  loading: '音声設定を読み込み中…', loadError: '音声設定を読み込めませんでした。閉じてから開き直してください。',
  previewError: '試聴できませんでした。音声サービスと音声出力を確認して再試行してください。',
  saveError: '一部の設定を保存できませんでした。ホストに受け入れられた認証情報は保存されています。設定を開き直して確認してください。',
  readonly: 'このプロファイルの音声設定は読み取り専用です。', changed: '変更は次の通話または試聴から適用されます。',
} satisfies Record<keyof typeof settingsEn, string>

/** Spanish voice settings and preview controls. */
export const settingsEs = {
  doubaoCredentials: 'Credenciales de Doubao', apiKey: 'Clave de API', appId: 'App ID (consola antigua)', accessToken: 'Token de acceso (consola antigua)',
  configured: 'Configurado', notConfigured: 'Sin configurar', keepCredential: 'Déjalo vacío para conservar el valor guardado', enterCredential: 'Introduce tu credencial',
  credentialHint: 'Usa una clave de API, o bien el App ID y el token de acceso de la consola antigua. La clave de API tiene prioridad. Aplicar guarda en el almacén de credenciales del Host; los secretos guardados nunca se muestran. Habilita el servicio de diálogo en tiempo real en Volcengine. Restaurar los valores predeterminados no elimina las credenciales.',
  credentialsUnavailable: 'Los controles de credenciales no están disponibles. Vuelve a abrir los ajustes después de actualizar el Host.',
  title: 'Llamada de voz', description: 'Elige el modo de llamada, la voz de Doubao y cómo suena el asistente.',
  callMode: 'Modo de llamada', callModeVoice: 'Llamada de voz (Doubao Seeduplex)', callModeVideo: 'Videollamada (Doubao SeedRealtime)',
  callModeHint: 'La voz en tiempo real usa Doubao Seeduplex para una llamada full-duplex. El trabajo complejo se delega al Agent de esta conversación con delegate_to_agent; las aprobaciones siguen apareciendo en la app y al colgar se guarda un resumen de la llamada en la conversación.',
  callModeVideoHint: 'Las videollamadas envían hasta dos fotogramas JPEG por segundo desde tu cámara; el modelo ve la escena y responde solo con voz. El trabajo complejo se delega al Agent de esta conversación.',
  speaker: 'Voz', xiaohe: 'Xiaohe 2.0', xiaoheDescription: 'Voz femenina clara y cálida', vivi: 'Vivi 2.0', viviDescription: 'Voz femenina brillante y expresiva',
  yunzhou: 'Yunzhou 2.0', yunzhouDescription: 'Voz masculina serena y relajada', xiaotian: 'Xiaotian 2.0', xiaotianDescription: 'Voz masculina clara y juvenil',
  customDescription: 'Voz personalizada configurada en el Host',
  speechRate: 'Velocidad del habla', volume: 'Volumen de reproducción', volumeHint: 'Se guarda solo en este cliente. No cambia el volumen del sistema.',
  example: 'Texto de prueba', exampleDefault: '¡Hola! Estoy listo para ayudar. Exploremos juntos tu próxima idea.',
  preview: 'Probar la voz', stop: 'Detener la prueba', previewing: 'Reproduciendo la prueba…',
  previewHint: 'La prueba usa estos ajustes provisionales. Durante una llamada, el micrófono y la reproducción se pausan hasta que termina.',
  defaults: 'Restaurar valores', cancel: 'Cancelar', apply: 'Aplicar', applying: 'Aplicando…', close: 'Cerrar los ajustes de voz',
  loading: 'Cargando los ajustes de voz…', loadError: 'No se pudieron cargar los ajustes de voz. Ciérralos y vuelve a abrirlos.',
  previewError: 'La prueba falló. Comprueba el servicio de voz y la salida de audio y vuelve a intentarlo.',
  saveError: 'Algunos cambios no se pudieron guardar. Las credenciales aceptadas por el Host siguen guardadas. Vuelve a abrir los ajustes para comprobarlo.',
  readonly: 'Las preferencias de voz son de solo lectura en este perfil.', changed: 'Los cambios se aplican a la próxima llamada o prueba.',
} satisfies Record<keyof typeof settingsEn, string>

/** French voice settings and preview controls. */
export const settingsFr = {
  doubaoCredentials: 'Identifiants Doubao', apiKey: 'Clé API', appId: 'App ID (ancienne console)', accessToken: 'Jeton d’accès (ancienne console)',
  configured: 'Configuré', notConfigured: 'Non configuré', keepCredential: 'Laissez vide pour conserver la valeur enregistrée', enterCredential: 'Saisissez votre identifiant',
  credentialHint: 'Utilisez une clé API, ou l’App ID et le jeton d’accès de l’ancienne console. La clé API est prioritaire. Appliquer enregistre dans le magasin d’identifiants du Host ; les secrets enregistrés ne sont jamais affichés. Activez le service de dialogue en temps réel dans Volcengine. La restauration des valeurs par défaut ne supprime pas les identifiants.',
  credentialsUnavailable: 'Les contrôles d’identifiants sont indisponibles. Rouvrez les paramètres après avoir mis à jour le Host.',
  title: 'Appel vocal', description: 'Choisissez le mode d’appel, la voix Doubao et la façon dont l’assistant s’exprime.',
  callMode: 'Mode d’appel', callModeVoice: 'Appel vocal (Doubao Seeduplex)', callModeVideo: 'Appel vidéo (Doubao SeedRealtime)',
  callModeHint: 'La voix en temps réel utilise Doubao Seeduplex pour un appel full-duplex. Le travail complexe est confié à l’Agent de cette conversation via delegate_to_agent ; les approbations restent dans l’application et un compte rendu de l’appel est enregistré dans la conversation à la fin.',
  callModeVideoHint: 'Les appels vidéo envoient jusqu’à deux images JPEG par seconde ; le modèle voit la scène et répond uniquement en voix. Le travail complexe est confié à l’Agent de cette conversation.',
  speaker: 'Voix', xiaohe: 'Xiaohe 2.0', xiaoheDescription: 'Voix féminine claire et chaleureuse', vivi: 'Vivi 2.0', viviDescription: 'Voix féminine vive et expressive',
  yunzhou: 'Yunzhou 2.0', yunzhouDescription: 'Voix masculine posée et détendue', xiaotian: 'Xiaotian 2.0', xiaotianDescription: 'Voix masculine claire et jeune',
  customDescription: 'Voix personnalisée configurée sur le Host',
  speechRate: 'Débit de parole', volume: 'Volume de lecture', volumeHint: 'Enregistré dans ce client uniquement. Cela ne change pas le volume du système.',
  example: 'Texte d’essai', exampleDefault: 'Bonjour ! Je suis prêt à vous aider. Explorons ensemble votre prochaine idée.',
  preview: 'Tester la voix', stop: 'Arrêter l’essai', previewing: 'Lecture de l’essai…',
  previewHint: 'L’essai utilise ces réglages provisoires. Pendant un appel, le microphone et la lecture sont suspendus jusqu’à la fin de l’essai.',
  defaults: 'Rétablir les valeurs', cancel: 'Annuler', apply: 'Appliquer', applying: 'Application…', close: 'Fermer les réglages vocaux',
  loading: 'Chargement des réglages vocaux…', loadError: 'Les réglages vocaux n’ont pas pu être chargés. Fermez puis rouvrez.',
  previewError: 'L’essai a échoué. Vérifiez le service vocal et la sortie audio, puis réessayez.',
  saveError: 'Certaines modifications n’ont pas pu être enregistrées. Les identifiants acceptés par le Host restent enregistrés. Rouvrez les réglages pour vérifier.',
  readonly: 'Les préférences vocales sont en lecture seule dans ce profil.', changed: 'Les modifications s’appliquent au prochain appel ou essai.',
} satisfies Record<keyof typeof settingsEn, string>

/** German voice settings and preview controls. */
export const settingsDe = {
  doubaoCredentials: 'Doubao-Zugangsdaten', apiKey: 'API-Schlüssel', appId: 'App-ID (alte Konsole)', accessToken: 'Access-Token (alte Konsole)',
  configured: 'Konfiguriert', notConfigured: 'Nicht konfiguriert', keepCredential: 'Leer lassen, um den gespeicherten Wert zu behalten', enterCredential: 'Zugangsdaten eingeben',
  credentialHint: 'Verwende einen API-Schlüssel oder App-ID und Access-Token der alten Konsole. Der API-Schlüssel hat Vorrang. „Anwenden“ speichert im Zugangsdatenspeicher des Hosts; gespeicherte Geheimnisse werden nie angezeigt. Aktiviere den Echtzeit-Dialogdienst in Volcengine. „Standard wiederherstellen“ löscht keine Zugangsdaten.',
  credentialsUnavailable: 'Die Zugangsdaten-Steuerung ist nicht verfügbar. Öffne die Einstellungen nach einer Host-Aktualisierung erneut.',
  title: 'Sprachanruf', description: 'Wähle Anrufmodus, Doubao-Stimme und wie der Assistent klingt.',
  callMode: 'Anrufmodus', callModeVoice: 'Sprachanruf (Doubao Seeduplex)', callModeVideo: 'Videoanruf (Doubao SeedRealtime)',
  callModeHint: 'Echtzeit-Sprache nutzt Doubao Seeduplex für einen Vollduplex-Anruf. Aufwändige Arbeit wird über delegate_to_agent an den Agent dieser Unterhaltung übergeben; Freigaben erscheinen weiterhin in der App, und beim Auflegen wird ein Anrufbericht in der Unterhaltung gespeichert.',
  callModeVideoHint: 'Videoanrufe senden bis zu zwei JPEG-Bilder pro Sekunde von deiner Kamera; das Modell sieht die Szene und antwortet nur mit Sprache. Aufwändige Arbeit geht an den Agent dieser Unterhaltung.',
  speaker: 'Stimme', xiaohe: 'Xiaohe 2.0', xiaoheDescription: 'Klare, warme Frauenstimme', vivi: 'Vivi 2.0', viviDescription: 'Helle, ausdrucksstarke Frauenstimme',
  yunzhou: 'Yunzhou 2.0', yunzhouDescription: 'Ruhige, entspannte Männerstimme', xiaotian: 'Xiaotian 2.0', xiaotianDescription: 'Klare, junge Männerstimme',
  customDescription: 'Eigene, auf dem Host konfigurierte Stimme',
  speechRate: 'Sprechtempo', volume: 'Wiedergabelautstärke', volumeHint: 'Wird nur in diesem Client gespeichert. Die Systemlautstärke bleibt unverändert.',
  example: 'Vorschautext', exampleDefault: 'Hallo! Ich bin bereit zu helfen. Lass uns deine nächste Idee erkunden.',
  preview: 'Stimme anhören', stop: 'Vorschau stoppen', previewing: 'Vorschau wird abgespielt…',
  previewHint: 'Die Vorschau nutzt diese Entwurfseinstellungen. Während eines Anrufs pausieren Mikrofon und Wiedergabe, bis die Vorschau endet.',
  defaults: 'Standard wiederherstellen', cancel: 'Abbrechen', apply: 'Anwenden', applying: 'Wird angewendet…', close: 'Spracheinstellungen schließen',
  loading: 'Spracheinstellungen werden geladen…', loadError: 'Spracheinstellungen konnten nicht geladen werden. Schließen und erneut öffnen.',
  previewError: 'Die Vorschau ist fehlgeschlagen. Prüfe den Sprachdienst und die Audioausgabe und versuche es erneut.',
  saveError: 'Einige Änderungen konnten nicht gespeichert werden. Vom Host akzeptierte Zugangsdaten bleiben gespeichert. Öffne die Einstellungen erneut zur Prüfung.',
  readonly: 'Spracheinstellungen sind in diesem Profil schreibgeschützt.', changed: 'Änderungen gelten für den nächsten Anruf oder die nächste Vorschau.',
} satisfies Record<keyof typeof settingsEn, string>

/** Russian voice settings and preview controls. */
export const settingsRu = {
  doubaoCredentials: 'Учётные данные Doubao', apiKey: 'Ключ API', appId: 'App ID (старая консоль)', accessToken: 'Токен доступа (старая консоль)',
  configured: 'Настроено', notConfigured: 'Не настроено', keepCredential: 'Оставьте пустым, чтобы сохранить значение', enterCredential: 'Введите учётные данные',
  credentialHint: 'Используйте ключ API либо App ID и токен доступа старой консоли. Ключ API имеет приоритет. «Применить» сохраняет данные в хранилище учётных данных хоста; сохранённые секреты не отображаются. Включите сервис диалога в реальном времени в Volcengine. Восстановление значений по умолчанию не удаляет учётные данные.',
  credentialsUnavailable: 'Управление учётными данными недоступно. Откройте настройки заново после обновления хоста.',
  title: 'Голосовой вызов', description: 'Выберите режим вызова, голос Doubao и манеру речи ассистента.',
  callMode: 'Режим вызова', callModeVoice: 'Голосовой вызов (Doubao Seeduplex)', callModeVideo: 'Видеовызов (Doubao SeedRealtime)',
  callModeHint: 'Голос в реальном времени использует Doubao Seeduplex для полнодуплексного вызова. Сложная работа передаётся агенту этого разговора через delegate_to_agent; подтверждения по-прежнему появляются в приложении, а при завершении вызова в разговор записывается краткий итог.',
  callModeVideoHint: 'Видеовызовы отправляют до двух JPEG-кадров в секунду с камеры; модель видит сцену и отвечает только голосом. Сложная работа передаётся агенту этого разговора.',
  speaker: 'Голос', xiaohe: 'Xiaohe 2.0', xiaoheDescription: 'Чистый тёплый женский голос', vivi: 'Vivi 2.0', viviDescription: 'Яркий выразительный женский голос',
  yunzhou: 'Yunzhou 2.0', yunzhouDescription: 'Спокойный расслабленный мужской голос', xiaotian: 'Xiaotian 2.0', xiaotianDescription: 'Чистый молодой мужской голос',
  customDescription: 'Свой голос, настроенный на хосте',
  speechRate: 'Темп речи', volume: 'Громкость воспроизведения', volumeHint: 'Сохраняется только в этом клиенте и не меняет громкость системы.',
  example: 'Текст для прослушивания', exampleDefault: 'Здравствуйте! Я готов помочь. Давайте вместе обсудим вашу следующую идею.',
  preview: 'Прослушать голос', stop: 'Остановить прослушивание', previewing: 'Идёт воспроизведение…',
  previewHint: 'Прослушивание использует текущий черновик настроек. Во время вызова микрофон и воспроизведение приостанавливаются до его окончания.',
  defaults: 'Восстановить значения', cancel: 'Отмена', apply: 'Применить', applying: 'Применение…', close: 'Закрыть настройки голоса',
  loading: 'Загрузка настроек голоса…', loadError: 'Не удалось загрузить настройки голоса. Закройте и откройте их снова.',
  previewError: 'Прослушивание не удалось. Проверьте голосовой сервис и аудиовыход и повторите попытку.',
  saveError: 'Часть изменений не сохранена. Учётные данные, принятые хостом, остаются сохранёнными. Откройте настройки снова для проверки.',
  readonly: 'Настройки голоса в этом профиле доступны только для чтения.', changed: 'Изменения применяются к следующему вызову или прослушиванию.',
} satisfies Record<keyof typeof settingsEn, string>

/** Portuguese voice settings and preview controls. */
export const settingsPt = {
  doubaoCredentials: 'Credenciais do Doubao', apiKey: 'Chave de API', appId: 'App ID (console antigo)', accessToken: 'Token de acesso (console antigo)',
  configured: 'Configurado', notConfigured: 'Não configurado', keepCredential: 'Deixe vazio para manter o valor salvo', enterCredential: 'Informe sua credencial',
  credentialHint: 'Use uma chave de API, ou o App ID e o token de acesso do console antigo. A chave de API tem prioridade. Aplicar salva no armazenamento de credenciais do Host; segredos salvos nunca são exibidos. Ative o serviço de diálogo em tempo real na Volcengine. Restaurar os padrões não remove as credenciais.',
  credentialsUnavailable: 'Os controles de credenciais não estão disponíveis. Reabra as configurações após atualizar o Host.',
  title: 'Chamada de voz', description: 'Escolha o modo de chamada, a voz Doubao e como o assistente soa.',
  callMode: 'Modo de chamada', callModeVoice: 'Chamada de voz (Doubao Seeduplex)', callModeVideo: 'Videochamada (Doubao SeedRealtime)',
  callModeHint: 'A voz em tempo real usa o Doubao Seeduplex para uma chamada full-duplex. O trabalho complexo é delegado ao Agent desta conversa por meio de delegate_to_agent; as aprovações continuam na interface e, ao encerrar, um resumo da chamada é gravado na conversa.',
  callModeVideoHint: 'As videochamadas enviam até dois quadros JPEG por segundo da câmera; o modelo vê a cena e responde apenas com voz. O trabalho complexo é delegado ao Agent desta conversa.',
  speaker: 'Voz', xiaohe: 'Xiaohe 2.0', xiaoheDescription: 'Voz feminina clara e acolhedora', vivi: 'Vivi 2.0', viviDescription: 'Voz feminina brilhante e expressiva',
  yunzhou: 'Yunzhou 2.0', yunzhouDescription: 'Voz masculina estável e tranquila', xiaotian: 'Xiaotian 2.0', xiaotianDescription: 'Voz masculina clara e jovem',
  customDescription: 'Voz personalizada configurada no Host',
  speechRate: 'Velocidade da fala', volume: 'Volume de reprodução', volumeHint: 'Salvo apenas neste cliente. Não altera o volume do sistema.',
  example: 'Texto de prévia', exampleDefault: 'Olá! Estou pronto para ajudar. Vamos explorar sua próxima ideia juntos.',
  preview: 'Testar a voz', stop: 'Parar a prévia', previewing: 'Reproduzindo a prévia…',
  previewHint: 'A prévia usa estas configurações provisórias. Durante uma chamada, o microfone e a reprodução pausam até a prévia terminar.',
  defaults: 'Restaurar padrões', cancel: 'Cancelar', apply: 'Aplicar', applying: 'Aplicando…', close: 'Fechar as configurações de voz',
  loading: 'Carregando as configurações de voz…', loadError: 'Não foi possível carregar as configurações de voz. Feche e reabra.',
  previewError: 'A prévia falhou. Verifique o serviço de voz e a saída de áudio e tente novamente.',
  saveError: 'Algumas alterações não puderam ser salvas. As credenciais aceitas pelo Host continuam salvas. Reabra as configurações para verificar.',
  readonly: 'As preferências de voz são somente leitura neste perfil.', changed: 'As alterações valem para a próxima chamada ou prévia.',
} satisfies Record<keyof typeof settingsEn, string>
declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    /** Voice call settings section and its recovery advice. */
    'voice-conversation.settings': keyof typeof settingsEn
  }
}
