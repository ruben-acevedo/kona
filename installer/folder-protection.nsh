; Use the checker embedded in this package, including when upgrading an older installation.
!macro konaExtractChecker
  InitPluginsDir
  File "/oname=$PLUGINSDIR\kona-folder-check.exe" "${PROJECT_DIR}/build-extra/Kona Uninstaller.exe"
!macroend

!macro konaCheckFolder DIR
  ClearErrors
  ExecWait '"$PLUGINSDIR\kona-folder-check.exe" --check-folder "${DIR}"' $R8
  ${If} ${Errors}
  ${OrIf} $R8 != 0
    DetailPrint "Cannot safely modify the Kona folder: ${DIR}"
    SetErrorLevel 3
    Quit
  ${EndIf}
!macroend

!macro konaPrevious ROOT ACTION SCOPE
  ReadRegStr $R9 ${ROOT} "${UNINSTALL_REGISTRY_KEY}" UninstallString
  !ifdef UNINSTALL_REGISTRY_KEY_2
    ${If} $R9 == ""
      ReadRegStr $R9 ${ROOT} "${UNINSTALL_REGISTRY_KEY_2}" UninstallString
    ${EndIf}
  !endif
  ${If} $R9 != ""
    ReadRegStr $R7 ${ROOT} "${INSTALL_REGISTRY_KEY}" InstallLocation
    ${If} $R7 == ""
      ; Every supported installer records InstallLocation. A damaged registration is ambiguous.
      SetErrorLevel 3
      Quit
    ${EndIf}
    !if "${ACTION}" == "check"
      !insertmacro konaCheckFolder "$R7"
    !else
      ReadRegDWORD $R8 ${ROOT} "${INSTALL_REGISTRY_KEY}" KonaSelectiveRemoval
      ${If} $R8 != 1
        ; Older wrappers split paths at spaces and their NSIS engine recursively deletes files.
        ; Retire that installation using the selective uninstaller from the incoming package.
        ClearErrors
        ExecWait '"$PLUGINSDIR\kona-migrate.exe" /S --updated --keep-shortcuts --kona-${SCOPE} _?=$R7' $R8
        ${If} ${Errors}
        ${OrIf} $R8 != 0
          SetErrorLevel 2
          Quit
        ${EndIf}
        ReadRegStr $R8 ${ROOT} "${UNINSTALL_REGISTRY_KEY}" UninstallString
        ${If} $R8 != ""
          SetErrorLevel 2
          Quit
        ${EndIf}
      ${EndIf}
    !endif
  ${EndIf}
!macroend

!macro customInit
  !insertmacro konaExtractChecker
  !insertmacro konaCheckFolder "$INSTDIR"
  File "/oname=$PLUGINSDIR\kona-migrate.exe" "${UNINSTALLER_OUT_FILE}"
  !insertmacro konaPrevious SHELL_CONTEXT check installed
  ${If} $installMode == "all"
    !insertmacro konaPrevious HKCU check currentuser
  ${EndIf}
  !insertmacro konaPrevious SHELL_CONTEXT migrate installed
  ${If} $installMode == "all"
    !insertmacro konaPrevious HKCU migrate currentuser
  ${EndIf}
!macroend

!macro customUnInit
  ${StdUtils.TestParameter} $R8 "kona-currentuser"
  ${If} $R8 == "true"
    SetShellVarContext current
    StrCpy $installMode CurrentUser
    ReadRegStr $INSTDIR HKCU "${INSTALL_REGISTRY_KEY}" InstallLocation
    ${If} $INSTDIR == ""
      SetErrorLevel 3
      Quit
    ${EndIf}
  ${EndIf}
  !insertmacro konaExtractChecker
  !insertmacro konaCheckFolder "$INSTDIR"
!macroend

!macro konaStageFile NAME
  ${If} ${FileExists} "$INSTDIR\${NAME}"
    ClearErrors
    Rename "$INSTDIR\${NAME}" "$PLUGINSDIR\old-install\${NAME}"
    IfErrors konaRestore
  ${EndIf}
!macroend

!macro customRemoveFiles
  SetOutPath $TEMP
  Delete "$INSTDIR\${UNINSTALL_FILENAME}"
  RMDir "$INSTDIR"
!macroend

!macro konaStageRemoval
  ; Stage only packaged files. Roll back a locked file before changing the registry or shortcuts.
  CreateDirectory "$PLUGINSDIR\old-install"
  !include "${PROJECT_DIR}/build-extra/remove-files.nsh"
  Goto konaStaged
  konaRestore:
    Push ""
    Call un.restoreFiles
    Pop $R0
    SetErrorLevel 2
    Quit
  konaStaged:
!macroend
