package routemcp

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import java.io.File

@Serializable
data class WaypointDto(val lat: Double, val lon: Double)

@Serializable
data class AvoidDto(val lat: Double, val lon: Double, @SerialName("radius_m") val radiusM: Double = 300.0)

@Serializable
data class RoutePreset(
    val description: String = "",
    val waypoints: List<WaypointDto>,
    val avoid: List<AvoidDto> = emptyList(),
    val profile: String = "fastbike",
)

@Serializable
private data class PresetsFile(val routes: Map<String, RoutePreset> = emptyMap())

/** Keep personal presets in PRESETS_FILE outside the repository. */
class PresetStore(private val file: File) {
    private val json = Json { ignoreUnknownKeys = true; prettyPrint = true }

    fun list(): Map<String, RoutePreset> =
        runCatching { json.decodeFromString<PresetsFile>(file.readText()).routes }.getOrDefault(emptyMap())

    fun get(name: String): RoutePreset? = list()[name]

    fun ensureSeeded() {
        if (file.exists()) return
        runCatching {
            file.parentFile?.mkdirs()
            file.writeText("{\"routes\":{}}\n")
        }
    }
}
