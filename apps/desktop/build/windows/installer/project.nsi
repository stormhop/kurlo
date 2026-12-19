Unicode true

!define /ifndef REQUEST_EXECUTION_LEVEL "user"
!define /ifndef WAILS_INSTALL_SCOPE "user"

!include /CHARSET=UTF8 "wails_tools.nsh"
!include "LogicLib.nsh"

!searchparse /noerrors "${INFO_PRODUCTVERSION}-" "" INFO_PRODUCTVERSION_NUMERIC "-"

VIProductVersion "${INFO_PRODUCTVERSION_NUMERIC}.0"
VIFileVersion    "${INFO_PRODUCTVERSION_NUMERIC}.0"

VIAddVersionKey "CompanyName"     "${INFO_COMPANYNAME}"
VIAddVersionKey "FileDescription" "${INFO_PRODUCTNAME} Installer"
VIAddVersionKey "ProductVersion"  "${INFO_PRODUCTVERSION}"
VIAddVersionKey "FileVersion"     "${INFO_PRODUCTVERSION}"
VIAddVersionKey "LegalCopyright"  "${INFO_COPYRIGHT}"
VIAddVersionKey "ProductName"     "${INFO_PRODUCTNAME}"

ManifestDPIAware true

Icon "..\icon.ico"
UninstallIcon "..\icon.ico"
Page instfiles
UninstPage instfiles

Name "${INFO_PRODUCTNAME}"
OutFile "..\..\bin\${INFO_PROJECTNAME}-${ARCH}-installer.exe"
InstallDir "$LOCALAPPDATA\Programs\${INFO_PRODUCTNAME}"
ShowInstDetails hide
ShowUninstDetails hide

Var StageDir
Var Report
Var Params
Var RegisteredPath

!ifdef SUPPORTS_AMD64
    !system 'node build-ui.mjs amd64 "${ARG_WAILS_AMD64_BINARY}"' = 0
!endif
!ifdef SUPPORTS_ARM64
    !system 'node build-ui.mjs arm64 "${ARG_WAILS_ARM64_BINARY}"' = 0
!endif

!macro Panorama mode
    ${GetParameters} $Params
    SetRegView 64
    ${If} ${Silent}
        ClearErrors
        ${GetOptions} $Params "/PANORAMA" $0
        ${IfNot} ${Errors}
            System::Call 'kernel32::GetStdHandle(i -11) p.r0'
            StrCpy $Report $0
        ${EndIf}
        Return
    ${EndIf}

    InitPluginsDir
    ClearErrors
    !ifdef SUPPORTS_AMD64
        ${If} ${IsNativeAMD64}
            File "/oname=$PLUGINSDIR\Panorama.exe" "tmp\panorama-amd64.exe"
        ${EndIf}
    !endif
    !ifdef SUPPORTS_ARM64
        ${If} ${IsNativeARM64}
            File "/oname=$PLUGINSDIR\Panorama.exe" "tmp\panorama-arm64.exe"
        ${EndIf}
    !endif
    IfErrors failed
    StrCpy $1 "${mode}"
    !if "${mode}" == "install"
        ReadRegStr $0 HKLM "${UNINST_KEY}" "UninstallString"
        ${If} $0 != ""
            StrCpy $1 "upgrade"
        ${EndIf}
    !endif
    ClearErrors
    ExecWait '"$PLUGINSDIR\Panorama.exe" "$EXEPATH" "$INSTDIR" "${INFO_PRODUCTVERSION}" "${PRODUCT_EXECUTABLE}" "$1"' $0
    IfErrors failed
    SetErrorLevel $0
    Quit
    failed:
    MessageBox MB_ICONSTOP "Kurlo Setup could not start. Check your temporary folder and try again."
    SetErrorLevel 2
    Quit
!macroend

Function .onInit
    !insertmacro wails.checkArchitecture
    !insertmacro Panorama install
FunctionEnd

Function un.onInit
    !insertmacro Panorama uninstall
FunctionEnd

!macro ReportStage id
    ${If} $Report != ""
        FileWrite $Report "${id}"
    ${EndIf}
!macroend

!macro FailSetup code
    SetErrorLevel ${code}
    Abort
!macroend

Function RemoveMachineWideInstall
    ClearErrors
    ${GetOptions} $Params "/REMOVEOLD" $0
    IfErrors done
    ReadRegStr $0 HKLM "${UNINST_KEY}" "UninstallString"
    ${If} $0 == ""
        Return
    ${EndIf}
    StrCpy $1 $0 1
    ${If} $1 == '"'
        StrCpy $0 $0 -1 1
    ${EndIf}
    ExecShellWait "open" "$0" "/S"
    done:
FunctionEnd

!define RUNTIME_KEY "Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}"

Function CheckRuntime
    ReadRegStr $0 HKLM "SOFTWARE\WOW6432Node\${RUNTIME_KEY}" "pv"
    ${If} $0 == ""
    ${OrIf} $0 == "0.0.0.0"
        ReadRegStr $0 HKCU "Software\${RUNTIME_KEY}" "pv"
    ${EndIf}
    ${If} $0 == "0.0.0.0"
        StrCpy $0 ""
    ${EndIf}
FunctionEnd

Function InstallRuntime
    !insertmacro ReportStage 1
    Call CheckRuntime
    ${If} $0 != ""
        Return
    ${EndIf}
    !insertmacro ReportStage 2
    InitPluginsDir
    ClearErrors
    File "/oname=$PLUGINSDIR\MicrosoftEdgeWebview2Setup.exe" "tmp\MicrosoftEdgeWebview2Setup.exe"
    IfErrors runtimeFailed
    ExecWait '"$PLUGINSDIR\MicrosoftEdgeWebview2Setup.exe" /silent /install' $1
    IfErrors runtimeFailed
    Call CheckRuntime
    ${If} $0 != ""
        Return
    ${EndIf}
    runtimeFailed:
    !insertmacro FailSetup 11
FunctionEnd

Function ClearStage
    ${If} $StageDir != ""
        SetOutPath "$INSTDIR"
        Delete "$StageDir\${PRODUCT_EXECUTABLE}"
        RMDir "$StageDir"
    ${EndIf}
FunctionEnd

Function .onInstFailed
    Call ClearStage
FunctionEnd

Section
    !insertmacro wails.setShellContext
    Call InstallRuntime
    Call RemoveMachineWideInstall

    ClearErrors
    SetOutPath "$INSTDIR"
    IfErrors badFolder
    System::Call 'kernel32::GetCurrentProcessId() i.r1'
    StrCpy $2 "$INSTDIR\.kurlo-setup-$1"
    System::Call 'kernel32::CreateDirectoryW(w r2, p 0) i.r0'
    StrCmp $0 0 badFolder
    StrCpy $StageDir $2
    !insertmacro ReportStage 3
    ClearErrors
    SetOutPath "$StageDir"
    IfErrors badFolder
    !insertmacro wails.files
    IfErrors badFolder
    SetOutPath "$INSTDIR"
    StrCpy $1 "$StageDir\${PRODUCT_EXECUTABLE}"
    StrCpy $2 "$INSTDIR\${PRODUCT_EXECUTABLE}"
    System::Call 'kernel32::MoveFileExW(w r1, w r2, i 1) i.r0'
    ${If} $0 == 0
        !insertmacro FailSetup 13
    ${EndIf}
    Call ClearStage
    StrCpy $StageDir ""

    !insertmacro ReportStage 4
    ClearErrors
    !insertmacro wails.writeUninstaller
    IfErrors badRegistration

    !insertmacro ReportStage 5
    ClearErrors
    CreateShortcut "$SMPROGRAMS\${INFO_PRODUCTNAME}.lnk" "$INSTDIR\${PRODUCT_EXECUTABLE}"
    IfErrors badShortcut
    ${GetOptions} $Params "/NODESKTOP" $0
    ${If} ${Errors}
        ClearErrors
        CreateShortcut "$DESKTOP\${INFO_PRODUCTNAME}.lnk" "$INSTDIR\${PRODUCT_EXECUTABLE}"
        IfErrors badShortcut
    ${EndIf}

    ClearErrors
    !insertmacro wails.associateFiles
    !insertmacro wails.associateCustomProtocols
    IfErrors badRegistration
    SetErrorLevel 0
    Goto done
    badFolder:
    !insertmacro FailSetup 12
    badShortcut:
    !insertmacro FailSetup 14
    badRegistration:
    !insertmacro FailSetup 15
    done:
SectionEnd

Section "uninstall"
    !insertmacro wails.setShellContext
    !insertmacro ReportStage 6
    ClearErrors
    IfFileExists "$INSTDIR\${PRODUCT_EXECUTABLE}" 0 removed
    Delete "$INSTDIR\${PRODUCT_EXECUTABLE}"
    IfErrors appInUse
    IfFileExists "$INSTDIR\${PRODUCT_EXECUTABLE}" appInUse

    removed:
    !insertmacro ReportStage 7
    ReadRegStr $RegisteredPath HKCU "${UNINST_KEY}" "UninstallString"
    ${If} $RegisteredPath == '"$INSTDIR\uninstall.exe"'
        ClearErrors
        IfFileExists "$SMPROGRAMS\${INFO_PRODUCTNAME}.lnk" 0 +2
        Delete "$SMPROGRAMS\${INFO_PRODUCTNAME}.lnk"
        IfFileExists "$DESKTOP\${INFO_PRODUCTNAME}.lnk" 0 +2
        Delete "$DESKTOP\${INFO_PRODUCTNAME}.lnk"
        IfErrors cleanupFailed
        !insertmacro wails.unassociateFiles
        !insertmacro wails.unassociateCustomProtocols
    ${EndIf}

    !insertmacro ReportStage 8
    ClearErrors
    IfFileExists "$INSTDIR\uninstall.exe" 0 +2
    Delete "$INSTDIR\uninstall.exe"
    IfErrors cleanupFailed
    ${If} $RegisteredPath == '"$INSTDIR\uninstall.exe"'
        DeleteRegKey HKCU "${UNINST_KEY}"
        IfErrors cleanupFailed
    ${EndIf}
    SetOutPath "$TEMP"
    RMDir "$INSTDIR"
    SetErrorLevel 0
    Goto done
    appInUse:
    !insertmacro FailSetup 21
    cleanupFailed:
    !insertmacro FailSetup 22
    done:
SectionEnd
