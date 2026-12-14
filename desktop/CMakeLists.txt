cmake_minimum_required(VERSION 3.22)
project(OpenPakCommunity VERSION 0.1.0 LANGUAGES CXX)
find_package(Qt6 6.6 REQUIRED COMPONENTS Widgets WebEngineWidgets Svg)
qt_standard_project_setup()
qt_add_executable(openpak-community WIN32 MACOSX_BUNDLE main.cpp)
target_compile_features(openpak-community PRIVATE cxx_std_17)
target_link_libraries(openpak-community PRIVATE Qt6::Widgets Qt6::WebEngineWidgets Qt6::Svg)
qt_add_resources(openpak-community logo PREFIX "/" BASE "../assets" FILES "../assets/icon.svg")
set_target_properties(openpak-community PROPERTIES
    MACOSX_BUNDLE_GUI_IDENTIFIER org.openpak.community
    MACOSX_BUNDLE_BUNDLE_NAME "OpenPak Community")
install(TARGETS openpak-community BUNDLE DESTINATION . RUNTIME DESTINATION bin)
if(UNIX AND NOT APPLE)
  # Avoid ELF copy relocations for Qt data, including staticMetaObject.
  # Newer Qt builds require indirect external access even from PIE executables.
  target_compile_options(openpak-community PRIVATE -fPIC)
  install(FILES org.openpak.community.desktop DESTINATION share/applications)
  install(FILES ../assets/icon.svg DESTINATION share/icons/hicolor/scalable/apps RENAME org.openpak.community.svg)
endif()
include(CTest)
if(BUILD_TESTING)
  add_test(NAME desktop-state COMMAND openpak-community --test-state)
  add_test(NAME desktop-window COMMAND openpak-community --test-window)
  set_tests_properties(desktop-state desktop-window PROPERTIES ENVIRONMENT "QT_QPA_PLATFORM=offscreen")
endif()

# A relocatable preview for hosts that already supply the Qt runtime.
set(CPACK_GENERATOR TGZ)
set(CPACK_PACKAGE_NAME openpak-community)
set(CPACK_PACKAGE_VENDOR OpenPak)
install(FILES README.md ../LICENSE DESTINATION share/doc/openpak-community)
include(CPack)
