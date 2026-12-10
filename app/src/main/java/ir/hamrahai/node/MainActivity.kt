package ir.hamrahai.node

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

private val Background = Color(0xFF080D19)
private val SurfaceDark = Color(0xFF111B2D)
private val Cyan = Color(0xFF35E0D0)
private val Muted = Color(0xFF91A2B9)
private val White = Color(0xFFF2F6FC)

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = android.graphics.Color.rgb(8, 13, 25)
        window.navigationBarColor = android.graphics.Color.rgb(8, 13, 25)

        setContent {
            MaterialTheme {
                CompositionLocalProvider(
                    LocalLayoutDirection provides LayoutDirection.Rtl
                ) {
                    HamrahApp()
                }
            }
        }
    }
}

@Composable
fun HamrahApp() {
    var selectedTab by remember { mutableIntStateOf(0) }

    val tabs = listOf("خانه", "هوش محلی", "شبکه", "عملکرد", "کیف پول")

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(Background)
    ) {
        Column(
            modifier = Modifier
                .weight(1f)
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp)
        ) {
            Spacer(Modifier.height(24.dp))

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column {
                    Text("همراه AI", color = White, fontSize = 27.sp, fontWeight = FontWeight.Bold)
                    Text("هوش مصنوعی، همیشه همراه تو", color = Muted, fontSize = 12.sp)
                }
                Box(
                    modifier = Modifier
                        .size(46.dp)
                        .background(
                            Brush.linearGradient(listOf(Cyan, Color(0xFF2479B8))),
                            CircleShape
                        ),
                    contentAlignment = Alignment.Center
                ) {
                    Text("AI", color = Background, fontWeight = FontWeight.Black, fontSize = 18.sp)
                }
            }

            Spacer(Modifier.height(26.dp))

            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(
                        Brush.linearGradient(
                            listOf(Color(0xFF142D42), Color(0xFF122034), Color(0xFF17203A))
                        ),
                        RoundedCornerShape(24.dp)
                    )
                    .border(1.dp, Color(0xFF285366), RoundedCornerShape(24.dp))
                    .padding(20.dp)
            ) {
                Column {
                    Text("شبکه همراه AI", color = Cyan, fontSize = 13.sp)
                    Spacer(Modifier.height(8.dp))
                    Text("قدرت هوش مصنوعی،\nدر دستان تو", color = White, fontSize = 25.sp, fontWeight = FontWeight.Bold, lineHeight = 34.sp)
                    Spacer(Modifier.height(12.dp))
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Box(Modifier.size(8.dp).background(Color(0xFFFFB74D), CircleShape))
                        Spacer(Modifier.width(8.dp))
                        Text("گره دستگاه هنوز فعال نشده است", color = Muted, fontSize = 12.sp)
                    }
                }
            }

            Spacer(Modifier.height(25.dp))
            Text("شروع کار", color = White, fontSize = 19.sp, fontWeight = FontWeight.Bold)
            Spacer(Modifier.height(13.dp))

            ActionCard(
                title = "هوش مصنوعی محلی",
                description = "اجرای مدل هوش مصنوعی روی گوشی، حتی بدون اینترنت",
                icon = "✦",
                accent = Cyan,
                status = "موتور هوش مصنوعی هنوز نصب نشده"
            )

            Spacer(Modifier.height(12.dp))

            ActionCard(
                title = "مشارکت در شبکه و کسب درآمد",
                description = "کمک به شبکه هوش مصنوعی با توان پردازشی دستگاه",
                icon = "⌘",
                accent = Color(0xFF9D8CFF),
                status = "اتصال به شبکه هنوز راه‌اندازی نشده"
            )

            Spacer(Modifier.height(25.dp))
            Text("وضعیت دستگاه", color = White, fontSize = 19.sp, fontWeight = FontWeight.Bold)
            Spacer(Modifier.height(13.dp))

            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(SurfaceDark, RoundedCornerShape(20.dp))
                    .border(1.dp, Color(0xFF24334A), RoundedCornerShape(20.dp))
                    .padding(16.dp)
            ) {
                StatusRow("وضعیت گره", "متوقف", Color(0xFFFFB74D))
                StatusRow("موتور محلی", "آماده‌سازی نشده", Muted)
                StatusRow("اتصال شبکه", "قطع", Muted)
                StatusRow("وظایف پردازشی", "۰", Muted)
                StatusRow("پاداش تأییدشده", "۰", Muted)
            }

            Spacer(Modifier.height(24.dp))
            Text(
                "اطلاعات عملکرد واقعی دستگاه در نسخه‌های بعدی نمایش داده می‌شود.",
                color = Muted,
                fontSize = 11.sp,
                lineHeight = 18.sp
            )
            Spacer(Modifier.height(20.dp))
        }

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(Color(0xFF0D1524))
                .padding(vertical = 12.dp, horizontal = 5.dp),
            horizontalArrangement = Arrangement.SpaceEvenly
        ) {
            tabs.forEachIndexed { index, label ->
                Column(
                    modifier = Modifier
                        .weight(1f)
                        .clickable { selectedTab = index }
                        .padding(vertical = 5.dp),
                    horizontalAlignment = Alignment.CenterHorizontally
                ) {
                    Text(
                        listOf("⌂", "✦", "⌘", "▥", "◈")[index],
                        color = if (selectedTab == index) Cyan else Muted,
                        fontSize = 20.sp
                    )
                    Text(
                        label,
                        color = if (selectedTab == index) Cyan else Muted,
                        fontSize = 10.sp
                    )
                }
            }
        }
    }
}

@Composable
fun ActionCard(
    title: String,
    description: String,
    icon: String,
    accent: Color,
    status: String
) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(SurfaceDark, RoundedCornerShape(20.dp))
            .border(1.dp, Color(0xFF26364C), RoundedCornerShape(20.dp))
            .padding(16.dp)
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(
                modifier = Modifier
                    .size(44.dp)
                    .background(accent.copy(alpha = 0.13f), RoundedCornerShape(14.dp)),
                contentAlignment = Alignment.Center
            ) {
                Text(icon, color = accent, fontSize = 24.sp)
            }
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text(title, color = White, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                Spacer(Modifier.height(5.dp))
                Text(description, color = Muted, fontSize = 11.sp, lineHeight = 17.sp)
            }
        }
        Spacer(Modifier.height(14.dp))
        HorizontalDivider(color = Color(0xFF28364A))
        Spacer(Modifier.height(11.dp))
        Text(status, color = accent, fontSize = 11.sp)
    }
}

@Composable
fun StatusRow(label: String, value: String, valueColor: Color) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 9.dp),
        horizontalArrangement = Arrangement.SpaceBetween
    ) {
        Text(label, color = Muted, fontSize = 13.sp)
        Text(value, color = valueColor, fontSize = 13.sp, fontWeight = FontWeight.Medium)
    }
}
