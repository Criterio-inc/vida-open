// Skärmen ska vara tänd medan man flyger: den som styr med lutning rör inte skärmen.
#[tauri::command]
fn keep_awake(on: bool) {
  #[cfg(target_os = "ios")]
  if let Some(mtm) = objc2::MainThreadMarker::new() {
    objc2_ui_kit::UIApplication::sharedApplication(mtm).setIdleTimerDisabled(on);
  }
  #[cfg(not(target_os = "ios"))]
  let _ = on;
}

// Telefonens värmeläge enligt iOS: 0 normal, 1 varm, 2 het, 3 kritisk. -1 på andra system.
#[tauri::command]
fn thermal() -> i64 {
  #[cfg(target_os = "ios")]
  {
    objc2_foundation::NSProcessInfo::processInfo().thermalState().0 as i64
  }
  #[cfg(not(target_os = "ios"))]
  {
    -1
  }
}

// Strömsparläget sänker telefonens fart. Bara mätbygget frågar.
#[tauri::command]
fn low_power() -> bool {
  #[cfg(target_os = "ios")]
  {
    objc2_foundation::NSProcessInfo::processInfo().isLowPowerModeEnabled()
  }
  #[cfg(not(target_os = "ios"))]
  {
    false
  }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .invoke_handler(tauri::generate_handler![keep_awake, thermal, low_power])
    .run(tauri::generate_context!())
    .expect("Vida kunde inte starta");
}
