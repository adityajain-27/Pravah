allprojects {
    repositories {
        google()
        mavenCentral()
    }
}

val newBuildDir: Directory =
    rootProject.layout.buildDirectory
        .dir("../../build")
        .get()

rootProject.layout.buildDirectory.value(newBuildDir)

subprojects {
    val newSubprojectBuildDir: Directory = newBuildDir.dir(project.name)
    project.layout.buildDirectory.value(newSubprojectBuildDir)

    project.afterEvaluate {
        extensions.findByName("android")?.let { androidExtension ->
            try {
                val compileSdkProperty =
                    androidExtension.javaClass.methods
                        .firstOrNull { it.name == "setCompileSdk" }

                compileSdkProperty?.invoke(androidExtension, 36)
            } catch (e: Exception) {
                // Ignore projects that don't use Android
            }
        }
    }
}

subprojects {
    project.evaluationDependsOn(":app")
}

tasks.register<Delete>("clean") {
    delete(rootProject.layout.buildDirectory)
}