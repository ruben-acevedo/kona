; Included in the NSIS installer (package.json → build.nsis.include).
;
; 1. Windows' "Uninstall" now opens Kona's window ("Kona Uninstaller.exe", installed along
;    with the app). It runs the NSIS uninstaller silently; called with /S (updates, scripts) it just
;    passes on to NSIS. The direct silent uninstall stays in QuietUninstallString.
;
; 2. Registers Kona as a browser (as Chrome does): it shows up in Settings → Apps →
;    Default apps and can be chosen as the default browser. Windows doesn't let any app
;    make itself the default; Kona only opens that screen (ms-settings:defaultapps?registeredAppMachine=Kona).
;    KonaHTML is the type used for links (http/https) and saved pages (.html, .htm, .xhtml, .svg, .pdf).
!define KONA_CAPS "Software\Clients\StartMenuInternet\Kona\Capabilities"

!include "${PROJECT_DIR}/installer/folder-protection.nsh"

!macro customInstall
  WriteRegDWORD SHELL_CONTEXT "${INSTALL_REGISTRY_KEY}" KonaSelectiveRemoval 1
  WriteRegStr SHELL_CONTEXT "${UNINSTALL_REGISTRY_KEY}" UninstallString '"$INSTDIR\Kona Uninstaller.exe"'

  WriteRegStr SHELL_CONTEXT "Software\Classes\KonaHTML" "" "Kona HTML Document"
  WriteRegStr SHELL_CONTEXT "Software\Classes\KonaHTML" "FriendlyTypeName" "Kona HTML Document"
  WriteRegStr SHELL_CONTEXT "Software\Classes\KonaHTML" "URL Protocol" ""
  WriteRegStr SHELL_CONTEXT "Software\Classes\KonaHTML\Application" "ApplicationName" "Kona"
  WriteRegStr SHELL_CONTEXT "Software\Classes\KonaHTML\Application" "ApplicationIcon" '"$INSTDIR\Kona.exe",0'
  WriteRegStr SHELL_CONTEXT "Software\Classes\KonaHTML\Application" "AppUserModelId" "com.ruben-acevedo.kona"
  WriteRegStr SHELL_CONTEXT "Software\Classes\KonaHTML\DefaultIcon" "" '"$INSTDIR\Kona.exe",0'
  WriteRegStr SHELL_CONTEXT "Software\Classes\KonaHTML\shell\open\command" "" '"$INSTDIR\Kona.exe" -- "%1"'

  WriteRegStr SHELL_CONTEXT "Software\Clients\StartMenuInternet\Kona" "" "Kona"
  WriteRegStr SHELL_CONTEXT "Software\Clients\StartMenuInternet\Kona\DefaultIcon" "" '"$INSTDIR\Kona.exe",0'
  WriteRegStr SHELL_CONTEXT "Software\Clients\StartMenuInternet\Kona\shell\open\command" "" '"$INSTDIR\Kona.exe"'
  WriteRegStr SHELL_CONTEXT "${KONA_CAPS}" "ApplicationName" "Kona"
  WriteRegStr SHELL_CONTEXT "${KONA_CAPS}" "ApplicationDescription" "A web browser with smart design and high performance."
  WriteRegStr SHELL_CONTEXT "${KONA_CAPS}" "ApplicationIcon" '"$INSTDIR\Kona.exe",0'
  WriteRegStr SHELL_CONTEXT "${KONA_CAPS}\StartMenu" "StartMenuInternet" "Kona"
  WriteRegStr SHELL_CONTEXT "${KONA_CAPS}\URLAssociations" "http" "KonaHTML"
  WriteRegStr SHELL_CONTEXT "${KONA_CAPS}\URLAssociations" "https" "KonaHTML"
  WriteRegStr SHELL_CONTEXT "${KONA_CAPS}\FileAssociations" ".htm" "KonaHTML"
  WriteRegStr SHELL_CONTEXT "${KONA_CAPS}\FileAssociations" ".html" "KonaHTML"
  WriteRegStr SHELL_CONTEXT "${KONA_CAPS}\FileAssociations" ".xhtml" "KonaHTML"
  WriteRegStr SHELL_CONTEXT "${KONA_CAPS}\FileAssociations" ".svg" "KonaHTML"
  WriteRegStr SHELL_CONTEXT "${KONA_CAPS}\FileAssociations" ".pdf" "KonaHTML"
  WriteRegStr SHELL_CONTEXT "Software\RegisteredApplications" "Kona" "${KONA_CAPS}"
  ; tells Explorer the associations changed
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend

!macro customUnInstall
  !insertmacro konaStageRemoval
  DeleteRegValue SHELL_CONTEXT "Software\RegisteredApplications" "Kona"
  DeleteRegKey SHELL_CONTEXT "Software\Clients\StartMenuInternet\Kona"
  DeleteRegKey SHELL_CONTEXT "Software\Classes\KonaHTML"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend
